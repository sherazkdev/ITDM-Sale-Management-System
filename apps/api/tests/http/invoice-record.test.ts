import { beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import ExcelJS from "exceljs";
import { inflateSync } from "node:zlib";
import { buildApplication } from "../../src/server.js";
import { prepareTestDatabase } from "../helpers/prepare-test-database.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";
import { loginAsManager, loginAsItStaff } from "../helpers/role-test-sessions.js";
import { createUsdBudgetAllocation } from "../helpers/finance-test.js";

const path = "/api/v1/invoices";
const reportPath = "/api/v1/reports/invoices";

describe("Invoice Record", () => {
  beforeAll(prepareTestDatabase);

  it("links PO/LVO accounting, protects history, and exports paid and remaining values exactly", async () => {
    const db = new PrismaClient();
    try {
      const app = buildApplication().app;
      const cookie = await loginAsAdmin(app);
      const headers = sessionRequestHeaders(cookie);
      const stamp = Date.now();
      const vendor = await db.vendor.create({ data: { vendorName: "Invoice Record test supplier" } });
      const date = new Date("2026-12-01");
      const contract = await db.contract.create({ data: {
        contractNumber: `IR-CON-${stamp}`, vendorId: vendor.vendorId, startDate: date,
        expiryDate: new Date("2027-12-01"), contractValue: "30000", currency: "USD", accountAssignmentCategory: "K",
      } });
      const purchase = (kind: "PO" | "LVO") => db.purchaseOrder.create({ data: {
        poNumber: `IR-${kind}-${stamp}`, poDate: date, orderType: kind, vendorId: vendor.vendorId,
        contractId: contract.contractId, currency: "USD", totalAmount: "24000", status: "APPROVED",
        plant: "P001", glAccountOrCostCenter: "CC-4100", orderNetwork: "NET-27",
      } });
      const po = await purchase("PO");
      const lvo = await purchase("LVO");
      const { budgetId } = await createUsdBudgetAllocation(app, cookie, stamp);
      const input = { invoiceNumber: `IR-INV-${stamp}`, invoiceDate: "2026-12-02", purchaseOrderId: String(po.purchaseOrderId),
        invoiceAmount: "10000.01", onHold: true, remarks: "Awaiting billing confirmation" };
      for (const invalid of [{ invoiceDate: "2026-02-30" }, { invoiceAmount: "100.005" }, { plant: "P003" },
        { purchaseOrderId: null }, { serviceOrderNumber: "SO-BOTH" }, { currency: "PKR" }]) {
        await request(app).post(path).set(headers).send({ ...input, ...invalid }).expect(422);
      }
      const created = (await request(app).post(path).set(headers).send(input).expect(201)).body.data;
      const id = String(created.invoiceId);
      const url = `${path}/${id}`;
      await request(app).post(path).set(headers).send(input).expect(409);
      const get = async () => (await request(app).get(url).set(headers).expect(200)).body.data;
      expect(await get()).toMatchObject({
        invoiceStatus: "Hold", paymentStatus: "UNPAID", remarks: input.remarks,
        accounting: { orderReference: po.poNumber, plant: "P001", accountAssignmentCategory: "K", glAccountOrCostCenter: "CC-4100", orderNetwork: "NET-27" },
        purchaseOrder: { vendor: { vendorId: String(vendor.vendorId) }, contract: { contractId: String(contract.contractId) } },
      });
      const manager = sessionRequestHeaders(await loginAsManager());
      const staff = sessionRequestHeaders(await loginAsItStaff());
      await request(app).get(url).set(manager).expect(200);
      await request(app).patch(url).set(manager).send({ remarks: "Denied" }).expect(403);
      await request(app).delete(url).set(manager).expect(403);
      await request(app).get(reportPath).set(staff).expect(403);
      await request(app).get(url).set(staff).expect(403);

      await request(app).patch(url).set(headers).send({ purchaseOrderId: String(lvo.purchaseOrderId), onHold: false,
        plant: "P002", remarks: "Approved for processing" }).expect(200);
      await request(app).patch(url).set(headers).send({ invoiceAmount: "1" }).expect(422);
      await request(app).patch(`${url}/corrections`).set(headers).send({
        correctionReason: "Verified replacement invoice", invoiceAmount: "10000.02",
      }).expect(200);
      expect(await get()).toMatchObject({ invoiceStatus: "Under Process", invoiceAmount: "10000.02",
        accounting: { orderReference: lvo.poNumber, plant: "P002", accountAssignmentCategory: "K" } });
      const summary = async () => (await request(app).get(`/api/v1/budgets/${budgetId}/summary`).set(headers).expect(200)).body.data;
      expect((await summary()).utilizedUsd).toBe("0");
      await request(app).post(`${url}/post`).set(headers).send({ budgetId }).expect(200);
      await request(app).post(`${url}/post`).set(headers).send({ budgetId }).expect(409);
      const payments = `${url}/payments`;
      await request(app).delete(url).set(headers).expect(409);
      await request(app).patch(url).set(headers).send({ remarks: "Denied after posting" }).expect(409);
      await request(app).patch(`${url}/corrections`).set(headers).send({
        correctionReason: "Posted protection", invoiceAmount: "1",
      }).expect(403);
      const first = { amount: "4000.01", idempotencyKey: `IR-FIRST-${stamp}` };
      const responses = await Promise.all([1, 2].map(() => request(app).post(payments).set(headers).send(first)));
      for (const response of responses) {
        expect(response.status).toBe(201);
        expect(response.body.data).toMatchObject({ paidTotal: "4000.01", outstanding: "6000.01", paymentStatus: "PARTIAL" });
      }
      expect(await get()).toMatchObject({ invoiceStatus: "Under Process", paymentStatus: "PARTIAL" });
      await request(app).post(payments).set(headers).send({ amount: "6000.02", idempotencyKey: `IR-LIMIT-${stamp}` }).expect(409);
      await request(app).post(payments).set(headers).send({ amount: "0.001", idempotencyKey: `IR-PRECISION-${stamp}` }).expect(422);
      await request(app).post(payments).set(headers).send({ amount: "6000.01", idempotencyKey: `IR-FINAL-${stamp}` }).expect(201);
      expect(await get()).toMatchObject({ invoiceStatus: "Paid", paymentStatus: "PAID" });
      expect((await request(app).get(`${url}/balance`).set(headers).expect(200)).body.data)
        .toMatchObject({ totalValue: "10000.02", paidTotal: "10000.02", outstanding: "0" });
      await request(app).delete(url).set(headers).expect(409);
      const utilized = await summary();
      expect(utilized).toMatchObject({ utilizedUsd: "10000.02", actualPaidUsd: "10000.02" });
      expect(utilized.transactions.map((entry: { transactionType: string }) => entry.transactionType).sort())
        .toEqual(["ACTUAL_PAYMENT", "ACTUAL_PAYMENT", "COMMITTED_INVOICE"]);
      const contractView = await request(app).get(`/api/v1/contracts/${contract.contractId}/financial-summary`).set(headers).expect(200);
      expect(contractView.body.data.invoices).toEqual([expect.objectContaining({ invoiceId: id, poNumber: lvo.poNumber })]);

      const reportQuery = { search: input.invoiceNumber };
      const json = (await request(app).get(reportPath).query(reportQuery).set(headers).expect(200)).body.data;
      const [row] = json.rows;
      const fields = Object.fromEntries(json.header.map((key: string, index: number) => [key, row[index]]));
      expect(fields).toMatchObject({
        invoiceDate: input.invoiceDate, invoiceNumber: input.invoiceNumber, invoiceAmount: "10000.02",
        orderReference: lvo.poNumber, totalValue: "10000.02", remainingValue: "0", totalPaidValue: "10000.02",
        plant: "P002", accountAssignmentCategory: "K", glAccountOrCostCenter: "CC-4100", orderNetwork: "NET-27",
        invoiceStatus: "Paid", remarks: "Approved for processing",
      });
      const csv = await request(app).get(reportPath).query({ ...reportQuery, format: "csv" }).set(headers).expect(200);
      expect(csv.text).toContain(row.join(","));
      for (const format of ["xlsx", "pdf"]) {
        const result = await request(app).get(reportPath).query({ ...reportQuery, format }).set(headers).buffer(true)
          .parse((resp, done) => {
            const chunks: Buffer[] = [];
            resp.on("data", (chunk: Buffer) => chunks.push(chunk));
            resp.on("end", () => done(null, Buffer.concat(chunks)));
          }).expect(200);
        if (format === "xlsx") {
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(result.body);
          const values = workbook.getWorksheet("Export")?.getSheetValues() as Array<string[] | undefined>;
          expect(values.find((cells) => cells?.includes(input.invoiceNumber))?.slice(1)).toEqual(row);
        } else {
          const pdf = result.body.toString("latin1") as string;
          expect(pdf).toMatch(/^%PDF/);
          const visible = [...pdf.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].flatMap((part) => {
            try {
              const commands = inflateSync(Buffer.from(part[1]!, "latin1")).toString("latin1");
              return [...commands.matchAll(/\[([^\]]+)\]\s*TJ/g)].map((line) =>
                [...line[1]!.matchAll(/<([\da-f]+)>/gi)].map((field) => Buffer.from(field[1]!, "hex").toString("latin1")).join(""));
            } catch { return []; }
          }).join("").replace(/\s+/g, "");
          for (const value of [input.invoiceNumber, "10000.02", "NET-27", "Approved for processing"]) {
            expect(visible).toContain(value.replace(/\s+/g, ""));
          }
        }
      }
    } finally {
      await db.$disconnect();
    }
  });

  it("supports an external SO without a fake PO, keeps currency and blocks orphaned drafts", async () => {
    const app = buildApplication().app;
    const cookie = await loginAsAdmin(app);
    const headers = sessionRequestHeaders(cookie);
    const stamp = Date.now();
    const input = { invoiceNumber: `IR-SO-INV-${stamp}`, invoiceDate: "2026-12-03", serviceOrderNumber: `EXT-SO-${stamp}`,
      invoiceAmount: "9007199254740993.01", currency: "PKR", plant: "P002", glAccountOrCostCenter: "SO-CC",
      accountAssignmentCategory: "K", orderNetwork: "SO-Network", remarks: "External reference" };
    await request(app).post(path).set(headers).send({ ...input, currency: undefined }).expect(422);
    const so = (await request(app).post(path).set(headers).send(input).expect(201)).body.data;
    expect(so).toMatchObject({ purchaseOrderId: null, invoiceAmount: input.invoiceAmount, currency: "PKR" });
    const url = `${path}/${so.invoiceId}`;
    const list = (await request(app).get(path).query({ search: input.serviceOrderNumber }).set(headers).expect(200)).body.data;
    expect(list[0]).toMatchObject({ accounting: { orderReference: input.serviceOrderNumber, plant: "P002" } });
    await request(app).patch(url).set(headers).send({ serviceOrderNumber: "SO-DIFFERENT-CURRENCY", currency: "USD" }).expect(409);
    await request(app).delete(url).set(headers).expect(200);
    await request(app).get(url).set(headers).expect(404);
    const db = new PrismaClient();
    try {
      expect(await db.auditLog.count({ where: { action: "invoice.delete", targetId: so.invoiceId } })).toBe(1);
      const linked = (await request(app).post(path).set(headers).send({ ...input, invoiceAmount: "1000.10" }).expect(201)).body.data;
      const linkedUrl = `${path}/${linked.invoiceId}`;
      const document = await db.storedDocument.create({ data: {
        storageKey: `invoice-test-${stamp}`, originalFileName: "invoice.pdf", mimeType: "application/pdf",
        sizeBytes: 1n, sha256: "a".repeat(64),
      } });
      await db.documentLink.create({ data: { storedDocumentId: document.storedDocumentId,
        ownerType: "invoice", ownerId: `00${linked.invoiceId}` } });
      await request(app).delete(linkedUrl).set(headers).expect(409);
      const { budgetId } = await createUsdBudgetAllocation(app, cookie, stamp + 1);
      await request(app).post(`${linkedUrl}/post`).set(headers).send({ budgetId, commitmentExchangeRateToUsd: 0.01 }).expect(200);
      await request(app).post(`${linkedUrl}/payments`).set(headers).send({ amount: "400.05", idempotencyKey: `SO-PAY-${stamp}` }).expect(422);
      const paid = await request(app).post(`${linkedUrl}/payments`).set(headers).send({
        amount: "400.05", idempotencyKey: `SO-PAY-${stamp}`, exchangeRateToUsd: 0.01,
      }).expect(201);
      expect(paid.body.data).toMatchObject({ paidTotal: "400.05", paidTotalUsd: "4", outstanding: "600.05", currency: "PKR" });
      const legacy = await db.invoice.create({ data: {
        invoiceNumber: `IR-LEGACY-ZERO-${stamp}`, invoiceDate: new Date(input.invoiceDate),
        serviceOrderNumber: "OLD-SO", invoiceAmount: "0", currency: "PKR", paymentStatus: "UNPAID",
      } });
      const legacyView = await request(app).get(`${path}/${legacy.invoiceId}`).set(headers).expect(200);
      expect(legacyView.body.data.invoiceStatus).toBe("Under Process");

      const ledger = await db.budgetTransaction.findMany({ where: { invoiceId: BigInt(linked.invoiceId) } });
      expect(ledger).toHaveLength(2);
      expect(ledger.every((entry) => entry.purchaseOrderId === null)).toBe(true);
    } finally {
      await db.$disconnect();
    }
  });
});
