import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import ExcelJS from "exceljs";
import { inflateSync } from "node:zlib";
import { buildApplication } from "../../src/server.js";
import { contractTiming } from "../../src/shared/domain/contract-dates.js";
import { PermissionKeys } from "../../src/shared/auth/permissions.js";
import { generateSessionToken, hashSessionToken } from "../../src/shared/auth/session-token.js";
import { loadEnv } from "../../src/shared/config/env.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";
import { createUsdBudgetAllocation, postInvoiceToBudget } from "../helpers/finance-test.js";

describe("Annual Contracts", () => {
  let built: ReturnType<typeof buildApplication>;
  let cookie: string;
  const http = () => request(built.app);
  const admin = () => sessionRequestHeaders(cookie);

  beforeAll(async () => {
    built = buildApplication();
    cookie = await loginAsAdmin(built.app);
  });

  it("calculates UTC calendar days across leap day, month end, and expiry", () => {
    const start = new Date("2024-01-31");
    const expiry = new Date("2024-03-01");
    expect(contractTiming(start, expiry, new Date("2024-02-29"))).toEqual({
      durationDays: 30, remainingDays: 1, expired: false,
    });
    expect(contractTiming(start, expiry, expiry)).toMatchObject({ remainingDays: 0, expired: false });
    expect(contractTiming(start, expiry, new Date("2024-03-02"))).toMatchObject({ remainingDays: 0, expired: true });
  });

  it("persists assignments and exact values, audits a currency change, and protects linked financials and exports", async () => {
    const tag = Date.now();
    const { prisma } = built;
    const vendor = await http().post("/api/v1/vendors").set(admin()).send({ vendorName: `Annual Vendor ${tag}` }).expect(201);
    const vendorId = vendor.body.data.vendorId;
    const dept = await prisma.department.create({ data: { departmentCode: `AN-${tag}`, departmentName: `Annual IT ${tag}` } });
    const endUser = await prisma.employee.create({ data: {
      employeeNumber: `AN-${tag}`, fullName: `Annual End User ${tag}`, departmentId: dept.departmentId,
    } });
    const contractNumber = `AN-${tag}`;
    const input = {
      contractNumber, vendorId, startDate: "2024-01-31", expiryDate: "2024-03-01",
      contractValue: "9007199254740993.01", currency: "PKR", plant: "P001", budgetHead: "IT Maintenance",
      accountAssignmentCategory: "Service", departmentId: String(dept.departmentId), endUserId: String(endUser.employeeId),
    };
    await http().post("/api/v1/contracts").set(admin()).send({ ...input, startDate: "2024-02-30" }).expect(422);
    await http().post("/api/v1/contracts").set(admin()).send({ ...input, expiryDate: "2024-01-30" }).expect(422);
    await http().post("/api/v1/contracts").set(admin()).send({ ...input, plant: "P003" }).expect(422);
    await http().post("/api/v1/contracts").set(admin()).send({ ...input, contractValue: "1.001" }).expect(422);
    const legacy = await http().post("/api/v1/contracts").set(admin()).send({
      contractNumber: `Legacy-${tag}`, vendorId, startDate: input.startDate, expiryDate: input.expiryDate, contractValue: "",
    }).expect(201);
    expect(legacy.body.data).toMatchObject({ contractValue: null, plant: null, departmentId: null, endUserId: null });
    const contract = await http().post("/api/v1/contracts").set(admin()).send(input).expect(201);
    const contractId = contract.body.data.contractId;
    const contractPath = `/api/v1/contracts/${contractId}`;
    await http().post("/api/v1/contracts").set(admin()).send(input).expect(409);
    const view = await http().get(contractPath).set(admin()).expect(200);
    expect(view.body.data).toMatchObject({
      contractValue: input.contractValue, durationDays: 30, remainingDays: 0, expired: true, plant: "P001",
      budgetHead: input.budgetHead, accountAssignmentCategory: input.accountAssignmentCategory,
      department: { departmentName: dept.departmentName }, endUser: { fullName: endUser.fullName },
    });
    await prisma.employee.update({ where: { employeeId: endUser.employeeId }, data: { isActive: false } });
    await http().patch(contractPath).set(admin()).send({ plant: "P002" }).expect(200);
    await http().patch(`/api/v1/contracts/${legacy.body.data.contractId}`).set(admin())
      .send({ endUserId: input.endUserId }).expect(422);

    const poNumber = `LVO-${tag}`;
    const po = await http().post("/api/v1/low-value-orders").set(admin()).send({
      orderType: "LVO", poNumber, vendorId, contractId, poDate: "2026-01-02", currency: "PKR",
      expenseType: "OPEX", plant: "P002",
      lines: [{ lineNumber: 1, description: "AMC", lineType: "service", quantity: 1, unitPrice: 20000 }],
    }).expect(201);
    const purchaseOrderId = po.body.data.purchaseOrderId;
    const { budgetId } = await createUsdBudgetAllocation(built.app, cookie, tag);
    const invoice = await http().post("/api/v1/invoices").set(admin()).send({
      invoiceNumber: `AN-INV-${tag}`, purchaseOrderId, invoiceDate: "2026-03-01", invoiceAmount: 8000,
    }).expect(201);
    const invoiceId = invoice.body.data.invoiceId;
    await postInvoiceToBudget(built.app, cookie, invoiceId, budgetId, 0.004);
    await http().post(`/api/v1/invoices/${invoiceId}/payments`).set(admin())
      .send({ amount: 2000, exchangeRateToUsd: 0.004, idempotencyKey: `annual-${tag}` }).expect(201);
    const budgetPath = `/api/v1/budgets/${budgetId}/summary`;
    const budget = (await http().get(budgetPath).set(admin()).expect(200)).body.data;
    expect(Number(budget.committedUsd)).toBe(32);
    expect(Number(budget.actualPaidUsd)).toBe(8);
    const financialPath = `${contractPath}/financial-summary`;
    const before = await http().get(financialPath).set(admin()).expect(200);
    expect(before.body.data).toMatchObject({ mixedCurrency: false, remainingValue: "9007199254732993.01", paid: "2000.00" });
    const invoiceWithPayments = () => prisma.invoice.findUnique({
      where: { invoiceId: BigInt(invoiceId) }, include: { payments: true },
    });
    const beforeRecords = await invoiceWithPayments();
    await http().patch(contractPath).set(admin()).send({ currency: "USD" }).expect(422);
    await http().patch(contractPath).set(admin()).send({ currency: "USD", contractValue: "125.19" }).expect(200);
    const updated = await http().get(contractPath).set(admin()).expect(200);
    expect(updated.body.data).toMatchObject({
      currency: "USD", contractValue: "125.19", plant: "P002", endUserId: input.endUserId, departmentId: input.departmentId,
    });
    expect(await invoiceWithPayments()).toEqual(beforeRecords);
    expect((await http().get(budgetPath).set(admin()).expect(200)).body.data).toEqual(budget);
    const orders = await http().get(`${contractPath}/purchase-orders`).set(admin()).expect(200);
    expect(orders.body.data).toContainEqual(expect.objectContaining({ purchaseOrderId, currency: "PKR" }));
    await http().get(`/api/v1/search/purchase-orders/${poNumber}`).set(admin()).expect(200);
    const search = await http().get("/api/v1/search").query({ search: contractNumber, scope: "contract" }).set(admin()).expect(200);
    expect(search.body.data).toContainEqual(expect.objectContaining({ id: contractId, label: contractNumber }));
    const after = await http().get(financialPath).set(admin()).expect(200);
    expect(after.body.data).toMatchObject({
      mixedCurrency: true, remainingValue: null, byCurrency: [
        { currency: "PKR", postedInvoiced: "8000.00", paid: "2000.00", outstanding: "6000.00" },
      ],
    });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "contract.update", targetId: contractId }, orderBy: { auditLogId: "desc" },
    });
    expect(audit.actorUserId).not.toBeNull();
    expect(audit.metadata).toEqual({
      previous: { currency: "PKR", contractValue: input.contractValue },
      updated: { currency: "USD", contractValue: "125.19" },
    });

    const reportPath = "/api/v1/reports/contracts";
    const report = (await http().get(reportPath).set(admin()).expect(200)).body.data;
    const row: string[] = report.rows.find((cells: string[]) => cells[0] === contractNumber);
    expect(Object.fromEntries(report.header.map((field: string, i: number) => [field, row[i]]))).toMatchObject({
      vendor: vendor.body.data.vendorName, contractDate: "2024-01-31", expiryDate: "2024-03-01", durationDays: "30",
      remainingDays: "0", contractValue: "125.19", remainingValue: "Unavailable — mixed currencies",
      totalPaidValue: "PKR 2000.00", plant: "P002", budgetHead: input.budgetHead,
      accountAssignmentCategory: input.accountAssignmentCategory, departmentName: dept.departmentName,
      endUserName: endUser.fullName, currency: "USD",
    });
    const csv = await http().get(reportPath).query({ format: "csv" }).set(admin()).expect("Content-Type", /text\/csv/).expect(200);
    expect(csv.text).toContain("PKR 2000.00");
    for (const [format, mime, signature] of [
      ["xlsx", /spreadsheetml/, "PK"], ["pdf", /application\/pdf/, "%PDF"],
    ] as const) {
      const exportResult = await http().get(reportPath).query({ format }).set(admin()).buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () => done(null, Buffer.concat(chunks)));
        }).expect("Content-Type", mime).expect(200);
      expect(exportResult.body.subarray(0, signature.length).toString()).toBe(signature);
      if (format === "xlsx") {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(exportResult.body);
        const sheet = workbook.getWorksheet("Export")!;
        const exportedRows = sheet.getSheetValues() as Array<Array<string | undefined> | undefined>;
        expect(exportedRows[3]?.slice(1)).toEqual(report.header);
        expect(exportedRows.find((cells) => cells?.[1] === contractNumber)?.slice(1)).toEqual(row);
      } else {
        const pdf = exportResult.body.toString("latin1") as string;
        const visible = [...pdf.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].flatMap((match) => {
          let commands: string;
          try {
            commands = inflateSync(Buffer.from(match[1]!, "latin1")).toString("latin1");
          } catch {
            return [];
          }
          return [...commands.matchAll(/\[([^\]]+)\]\s*TJ/g)].map((line) =>
            [...line[1]!.matchAll(/<([\da-f]+)>/gi)].map((part) => Buffer.from(part[1]!, "hex").toString("latin1")).join(""),
          );
        }).join("").replace(/\s+/g, "");
        for (const field of report.header) expect(visible).toContain(field);
        for (const value of row) {
          expect(visible).toContain(value.replace(/—/g, "\x97").replace(/\s+/g, ""));
        }
      }
    }

    const permissions = await prisma.permission.findMany({
      where: { permissionKey: { in: [PermissionKeys.contractsRead, PermissionKeys.reportsRead] } },
    });
    expect(permissions).toHaveLength(2);
    const restricted = await prisma.user.create({ data: {
      username: `annual-report-${tag}`, displayName: "Annual report test", passwordHash: "test-only-session",
      userRoles: { create: { role: { create: {
        roleKey: `annual_report_${tag}`, displayName: "Annual report only",
        rolePermissions: { create: permissions.map(({ permissionId }) => ({ permissionId })) },
      } } } },
    } });
    const token = generateSessionToken();
    await prisma.session.create({ data: {
      userId: restricted.userId, tokenHash: hashSessionToken(token), expiresAt: new Date(Date.now() + 60_000),
    } });
    const restrictedHeaders = sessionRequestHeaders(`${loadEnv().SESSION_COOKIE_NAME}=${token}`);
    await http().get(financialPath).set(restrictedHeaders).expect(403);
    await http().patch(contractPath).set(restrictedHeaders).send({ plant: "P001" }).expect(403);
    const limited = (await http().get(reportPath).set(restrictedHeaders).expect(200)).body.data;
    expect(limited.header).not.toContain("remainingValue");
    expect(limited.header).not.toContain("totalPaidValue");
    expect(JSON.stringify(limited.rows)).not.toContain("PKR 2000.00");
  });
});
