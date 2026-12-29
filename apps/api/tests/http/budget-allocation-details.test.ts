import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import ExcelJS from "exceljs";
import { inflateSync } from "node:zlib";
import { buildApplication } from "../../src/server.js";
import { prepareTestDatabase } from "../helpers/prepare-test-database.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";
import { createUsdBudgetAllocation } from "../helpers/finance-test.js";

describe("Budget allocation details", () => {
  beforeAll(async () => {
    await prepareTestDatabase();
  });

  it("keeps display rates separate from LVO commitments and reports persisted allocation details", async () => {
    const app = buildApplication().app;
    const cookie = await loginAsAdmin(app);
    const headers = sessionRequestHeaders(cookie);
    const suffix = Date.now();
    const { budgetId: legacyId, financialYearId } = await createUsdBudgetAllocation(app, cookie, suffix);
    const input = {
      financialYearId, budgetCategory: "CAPEX", allocatedAmount: "100.25", currency: "USD",
      budgetHead: `Lab equipment ${suffix}`, allocateFor: "Calibration services",
      pkrPerUsd: "280.125", plnPerUsd: "4.12345678",
    };
    const allocations = "/api/v1/budget-allocations";
    await request(app).post(allocations).set(headers).send({ ...input, pkrPerUsd: "0" }).expect(422);
    await request(app).post(allocations).set(headers).send({ ...input, allocatedAmount: 9007199254740991 }).expect(422);
    await request(app).post(allocations).set(headers).send({ ...input, budgetCategory: "Unconfirmed" }).expect(422);
    const created = await request(app).post(allocations).set(headers).send(input).expect(201);
    const allocation = created.body.data;
    expect(allocation).toMatchObject({ totalBudgetPkr: "28082.53", totalBudgetPln: "413.38" });
    const budgetId = allocation.budgetId;
    const summary = async () => (await request(app).get(`/api/v1/budgets/${budgetId}/summary`).set(headers).expect(200)).body.data;
    const legacy = await request(app).get(`/api/v1/budgets/${legacyId}/summary`).set(headers).expect(200);
    expect(legacy.body.data).toMatchObject({ budgetHead: null, totalBudgetPkr: null, totalBudgetPln: null });

    const vendor = await request(app).post("/api/v1/vendors").set(headers).send({ vendorName: `Budget details ${suffix}` }).expect(201);
    const order = await request(app).post("/api/v1/low-value-orders").set(headers).send({
      orderType: "LVO", poNumber: `BUDGET-LVO-${suffix}`, vendorId: vendor.body.data.vendorId, poDate: "2026-06-01",
      currency: "USD", expenseType: "CAPEX", plant: "P001",
      lines: [{ lineNumber: 1, description: input.allocateFor, lineType: "service", quantity: 1, unitPrice: 125 }],
    }).expect(201);
    const invoice = await request(app).post("/api/v1/invoices").set(headers).send({
      invoiceNumber: `BUDGET-INV-${suffix}`, purchaseOrderId: order.body.data.purchaseOrderId,
      invoiceDate: "2026-06-05", invoiceAmount: 125,
    }).expect(201);
    const invoicePath = `/api/v1/invoices/${invoice.body.data.invoiceId}`;
    expect((await summary()).utilizedUsd).toBe("0");
    const posted = await request(app).post(`${invoicePath}/post`).set(headers).send({ budgetId }).expect(200);
    expect(posted.body.data.warnings.join(" ")).toContain("provisional local review");
    await request(app).post(`${invoicePath}/post`).set(headers).send({ budgetId }).expect(409);
    await request(app).post(`${invoicePath}/payments`).set(headers)
      .send({ amount: 15, idempotencyKey: `budget-details-pay-${suffix}` }).expect(201);
    const over = await summary();
    expect(over).toMatchObject({ utilizedUsd: "125", actualPaidUsd: "15", remainingUsd: "-24.75" });
    expect(over.overBudgetWarning).toContain("Over USD allocation");
    expect(over.transactions.map((entry: { transactionType: string }) => entry.transactionType).sort())
      .toEqual(["ACTUAL_PAYMENT", "COMMITTED_INVOICE"]);

    await request(app).patch(`${allocations}/${budgetId}/corrections`).set(headers)
      .send({ correctionReason: "Local verification", allocatedAmount: "150.01", pkrPerUsd: null }).expect(200);
    expect(await summary()).toMatchObject({
      budgetHead: input.budgetHead, allocateFor: input.allocateFor, utilizedUsd: "125", actualPaidUsd: "15",
      remainingUsd: "25.01", totalBudgetPkr: null, totalBudgetPln: "618.56", overBudgetWarning: null,
    });
    const search = await request(app).get(allocations).query({ search: input.budgetHead, page: 1 }).set(headers).expect(200);
    expect(search.body.meta.total).toBe(1);
    expect(search.body.data[0].budgetId).toBe(budgetId);

    const reportPath = "/api/v1/reports/budget-utilization";
    const report = await request(app).get(reportPath).query({ financialYearId }).set(headers).expect(200);
    const target = report.body.data.rows.find((row: string[]) => row.includes(input.budgetHead));
    expect(target).toEqual(expect.arrayContaining(["CAPEX", "150.01", "125", "25.01", "618.56", input.allocateFor]));
    const csv = await request(app).get(reportPath).query({ financialYearId, format: "csv" }).set(headers).expect(200);
    expect(csv.text).toContain(input.allocateFor);
    expect(csv.text).toContain("618.56");
    for (const format of ["xlsx", "pdf"]) {
      const binary = await request(app).get(reportPath).query({ financialYearId, format }).set(headers).buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () => done(null, Buffer.concat(chunks)));
        }).expect(200);
      if (format === "pdf") {
        const pdf = binary.body.toString("latin1") as string;
        expect(pdf).toMatch(/^%PDF/);
        const visible = [...pdf.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].flatMap((segment) => {
          try {
            const commands = inflateSync(Buffer.from(segment[1]!, "latin1")).toString("latin1");
            return [...commands.matchAll(/\[([^\]]+)\]\s*TJ/g)].map((line) =>
              [...line[1]!.matchAll(/<([\da-f]+)>/gi)].map((part) => Buffer.from(part[1]!, "hex").toString("latin1")).join(""));
          } catch {
            return [];
          }
        }).join("").replace(/\s+/g, "");
        expect(visible).toContain(input.budgetHead.replace(/\s+/g, ""));
        expect(visible).toContain("618.56");
      } else {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(binary.body);
        const sheet = workbook.getWorksheet("Export")!;
        const rows = sheet.getSheetValues() as Array<Array<string | undefined> | undefined>;
        expect(rows.find((cells) => cells?.includes(input.budgetHead))?.slice(1)).toEqual(target);
      }
    }
  });
});
