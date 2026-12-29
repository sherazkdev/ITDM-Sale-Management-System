import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { buildApplication } from "../../src/server.js";
import { prepareTestDatabase } from "../helpers/prepare-test-database.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";
import { globalSearch } from "../../src/modules/search/global-search.js";
import { createUsdBudgetAllocation, postInvoiceToBudget } from "../helpers/finance-test.js";
import ExcelJS from "exceljs";

let app: ReturnType<typeof buildApplication>["app"];
let prisma: ReturnType<typeof buildApplication>["prisma"];
let cookie: string;
let vendorId: string;
const stamp = Date.now();
const H = () => sessionRequestHeaders(cookie);
const lines = [
  { lineNumber: 10, description: "USB installation service", lineType: "service", quantity: 1, unitPrice: 150000, unitOfMeasure: "AU" },
  { lineNumber: 20, description: "Documentation charge", lineType: "charge", quantity: 1, unitPrice: 50000, unitOfMeasure: "AU" },
];
const order = (type: "PO" | "LVO", suffix: string) => ({ orderType: type, poNumber: `ACC-${stamp}-${suffix}`, vendorId, poDate: "2026-12-04", currency: "PKR", quotationReference: "TEST EMAIL", quotationDate: "2026-12-03", deliveryContact: "Test recipient", deliveryLocation: "Test facility", deliveryPeriod: "Within seven days", incoterms: "Test terms", subject: "USB installation", lines });

describe("Client corrections: persisted orders, search, permissions and official workbooks", () => {
  beforeAll(async () => {
    await prepareTestDatabase();
    ({ app, prisma } = buildApplication());
    cookie = await loginAsAdmin(app);
    vendorId = (await request(app).post("/api/v1/vendors").set(H()).send({vendorName: `Acceptance Vendor ${stamp}`, registrationNumber: `REG-${stamp}`, phone: "+92 (300) 234-5678"}).expect(201)).body.data.vendorId;
  });

  it("creates separate multi-line PO/LVO, persists PKR total, links invoice/budget and preserves type after edits", async () => {
    const contract = await request(app).post("/api/v1/contracts").set(H()).send({contractNumber: `ACC-C-${stamp}`, vendorId, startDate: "2026-01-01", expiryDate: "2027-12-31", currency: "PKR", contractValue: 500000}).expect(201);
    const po = (await request(app).post("/api/v1/purchase-orders").set(H()).send({...order("PO", "PO"), contractId: contract.body.data.contractId}).expect(201)).body.data;
    const lvo = (await request(app).post("/api/v1/low-value-orders").set(H()).send({...order("LVO", "LVO"), contractId: contract.body.data.contractId}).expect(201)).body.data;
    expect(lvo.orderType).toBe("LVO");
    expect(Number(lvo.totalAmount)).toBe(200000);
    expect(lvo.usdEquivalentAmount).toBeNull();
    for (const [type, record] of [["PO", po], ["LVO", lvo]]) {
      const list = await request(app).get("/api/v1/purchase-orders").query({orderType: type, search: `ACC-${stamp}`}).set(H()).expect(200);
      expect(list.body.data.map((r: {purchaseOrderId: string}) => r.purchaseOrderId)).toEqual([record.purchaseOrderId]);
      const saved = await prisma.purchaseOrder.findUniqueOrThrow({where: {purchaseOrderId: BigInt(record.purchaseOrderId)}, include: {lines: true}});
      expect(saved.lines).toHaveLength(2);
      expect(saved.orderType).toBe(type);
      expect(saved.vendorId.toString()).toBe(vendorId);
      expect(saved.deliveryPeriod).toBe("Within seven days");
      expect(saved.incoterms).toBe("Test terms");
    }
    await request(app).patch(`/api/v1/low-value-orders/${lvo.purchaseOrderId}`).set(H()).send({subject: "Updated USB installation", fxRateToUsd: 1, fxRateDate: "2026-12-04", fxRateSource: "Test-only manual rate"}).expect(200);
    const savedLvo = (await request(app).get(`/api/v1/low-value-orders/${lvo.purchaseOrderId}`).set(H()).expect(200)).body.data;
    expect(savedLvo.orderType).toBe("LVO");
    expect(savedLvo.subject).toBe("Updated USB installation");
    expect(Number(savedLvo.usdEquivalentAmount)).toBe(200000);
    const invoice = (await request(app).post("/api/v1/invoices").set(H()).send({invoiceNumber: `ACC-INV-${stamp}`, purchaseOrderId: lvo.purchaseOrderId, invoiceDate: "2026-12-04", invoiceAmount: 100000}).expect(201)).body.data;
    const {budgetId} = await createUsdBudgetAllocation(app, cookie, stamp, 10000);
    await postInvoiceToBudget(app, cookie, invoice.invoiceId, budgetId, 0.0036);
    const linked = await prisma.invoice.findUniqueOrThrow({where: {invoiceId: BigInt(invoice.invoiceId)}});
    expect(linked.purchaseOrderId?.toString()).toBe(lvo.purchaseOrderId);
    expect(linked.budgetId?.toString()).toBe(budgetId);
    const hub = await request(app).get(`/api/v1/search/purchase-orders/${lvo.poNumber}`).set(H()).expect(200);
    expect(hub.body.data.purchaseOrder.orderType).toBe("LVO");
    expect(hub.body.data.invoiceFinancials).toHaveLength(1);
    await request(app).post("/api/v1/low-value-orders").set(H()).send(order("LVO", "LVO")).expect(409);
    expect(await prisma.purchaseOrder.count({where: {poNumber: lvo.poNumber}})).toBe(1);
    const report = await request(app).get("/api/v1/reports/purchase-orders?format=json&orderType=LVO").set(H()).expect(200);
    expect(report.body.data.header).toContain("orderType");
    expect(report.body.data.rows.every((r: string[]) => r[2] === "LVO")).toBe(true);
    await request(app).get(`/api/v1/low-value-orders/${po.purchaseOrderId}`).set(H()).expect(409);
    await request(app).get(`/api/v1/low-value-orders/by-number/${po.poNumber}`).set(H()).expect(409);
    await request(app).get(`/api/v1/low-value-orders/by-number/${lvo.poNumber}`).set(H()).expect(200);
    await request(app).patch(`/api/v1/purchase-orders/${po.purchaseOrderId}`).set(H()).send({orderType: "LVO"}).expect(422);
  });

  it("rejects missing/invalid/cross-route types before any creation and enforces authentication", async () => {
    for (const [route, type] of [["purchase-orders", "LVO"], ["low-value-orders", "PO"], ["purchase-orders", "INVALID"], ["purchase-orders", undefined]]) {
      await request(app).post(`/api/v1/${route}`).set(H()).send({...order("PO", "BAD"), orderType: type}).expect(422);
    }
    expect(await prisma.purchaseOrder.count({where: {poNumber: `ACC-${stamp}-BAD`}})).toBe(0);
    await request(app).post("/api/v1/low-value-orders").send(order("LVO", "ANON")).expect(401);
    await request(app).get("/api/v1/search?search=USB").expect(401);
  });

  it("preserves unclassified historical headers when lines change", async () => {
    const legacy = await prisma.purchaseOrder.create({data: {poNumber: `ACC-LEGACY-${stamp}`, vendorId: BigInt(vendorId), poDate: new Date("2026-01-01"), currency: "USD", status: "APPROVED", totalAmount: 0, orderType: null}});
    await request(app).post(`/api/v1/purchase-orders/${legacy.purchaseOrderId}/lines`).set(H()).send({lineNumber: 1, description: "Historical edit", lineType: "goods", quantity: 1, unitPrice: 100}).expect(200);
    expect((await prisma.purchaseOrder.findUniqueOrThrow({where: {purchaseOrderId: legacy.purchaseOrderId}})).orderType).toBeNull();
  });

  it("searches partial employee names, normalized phones, email and authorized CNIC without exposing personal fields", async () => {
    const employee = await request(app).post("/api/v1/employees").set(H()).send({employeeNumber: `ACC-E-${stamp}`, fullName: `Acceptance USB Person ${stamp}`, officialPhone: "+92 (300) 123-4567", officialEmail: `acc${stamp}@example.test`, cnicNumber: "9999912345671", personalEmail: "secret-search@example.test"}).expect(201);
    for (const [searchBy, search] of [["all", "acceptance usb"], ["fullName", "USB Person"], ["phone", "3001234567"], ["employeeNumber", `ACC-E-${stamp}`], ["email", `acc${stamp}@example.test`], ["cnicNumber", "99999-1234567-1"]]) {
      const result = await request(app).get("/api/v1/employees").query({searchBy, search}).set(H()).expect(200);
      expect(result.body.data.some((r: {employeeId: string}) => r.employeeId === employee.body.data.employeeId)).toBe(true);
    }
    const unrelatedIdentifier = await request(app).get("/api/v1/employees").query({search: "NO-SUCH-EMP-1"}).set(H()).expect(200);
    expect(unrelatedIdentifier.body.data).toEqual([]);
    const restricted = new Set(["search.read", "employees.read"]);
    const hidden = await globalSearch(prisma, {search: "9999912345671", scope: "all", page: 1, pageSize: 20}, restricted);
    expect(hidden.items).toEqual([]);
    const found = await globalSearch(prisma, {search: "Acceptance USB", scope: "all", page: 1, pageSize: 20}, restricted);
    expect(found.items).toHaveLength(1);
    expect(found.items[0]).not.toHaveProperty("cnicNumber");
    expect(JSON.stringify(found)).not.toContain("secret-search");
    expect((await globalSearch(prisma, {search: "Acceptance", scope: "vendor", page: 1, pageSize: 20}, restricted)).items).toEqual([]);
  });

  it("handles USB backspace terms, punctuation, Unicode, empty queries, pagination and invalid limits", async () => {
    for (const search of ["USB", "US", "U", "", "   ", "%_", "' OR 1=1 --", "اردو", "💻"]) {
      const res = await request(app).get("/api/v1/search").query({search, pageSize: 1}).set(H()).expect(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeLessThanOrEqual(1);
      if (!search.trim()) expect(res.body.data).toEqual([]);
    }
    for (const query of [{pageSize: 1000}, {scope: "secret"}, {search: "x".repeat(101)}, {page: -1}]) {
      await request(app).get("/api/v1/search").query(query).set(H()).expect(422);
    }
    const vendor = await request(app).get("/api/v1/search").query({search: "3002345678", scope: "vendor"}).set(H()).expect(200);
    expect(vendor.body.data.some((r: {id: string}) => r.id === vendorId)).toBe(true);
  });

  it("official issuance and return downloads preserve template labels, merges and transaction data", async () => {
    const employee = (await request(app).post("/api/v1/employees").set(H()).send({employeeNumber: `ACC-FORM-${stamp}`, fullName: "Workbook Test Holder", department: "Test IT"}).expect(201)).body.data;
    const asset = (await request(app).post("/api/v1/assets").set(H()).send({assetCode: `ACC-FORM-${stamp}`, assetName: "USB workbook fixture", serialNumber: `TEST-${stamp}`}).expect(201)).body.data;
    for (const [route, template] of [["asset-issuances", process.env.ITDMS_ISSUANCE_TEMPLATE_PATH], ["asset-returns", process.env.ITDMS_RETURN_TEMPLATE_PATH]]) {
      expect(template).toBeTruthy();
      const movement = await request(app).post(`/api/v1/${route}`).set(H()).send({employeeId: employee.employeeId, receivingDepartment: "Test IT", assets: [{assetId: asset.assetId}]}).expect(201);
      const response = await request(app).get(`/api/v1/${route}/${movement.body.data.documentId}/official-xlsx`).set(H()).buffer(true).parse((res, done) => { const chunks: Buffer[] = []; res.on("data", (chunk: Buffer) => chunks.push(chunk)); res.on("end", () => done(null, Buffer.concat(chunks))); }).expect(200);
      const original = new ExcelJS.Workbook(); await original.xlsx.readFile(template!);
      const generated = new ExcelJS.Workbook(); await generated.xlsx.load(response.body);
      const source = original.worksheets[0]!; const sheet = generated.worksheets[0]!;
      expect(sheet.model.merges).toEqual(source.model.merges);
      for (const row of [5,7,9,11,13,15,17,19,21,23,25]) expect(sheet.getCell(`B${row}`).value).toEqual(source.getCell(`B${row}`).value);
      expect(JSON.stringify(sheet.model)).toContain(asset.assetCode);
      expect(JSON.stringify(sheet.model)).toContain(employee.fullName);
      expect(sheet.pageSetup.orientation).toBe(source.pageSetup.orientation);
      const actor = await prisma.user.findUniqueOrThrow({where: {username: "admin.dev"}});
      expect(sheet.getCell("D21").value).toBe(route === "asset-returns" ? employee.fullName : actor.displayName);
      expect(sheet.getCell("D23").value).toBe(route === "asset-returns" ? actor.displayName : employee.fullName);
      expect(sheet.getCell("D19").text).toContain(employee.fullName);
      expect(sheet.getCell("D25").value).toBe(movement.body.data.occurredAt.slice(0,10));
      expect(generated.model.media?.length).toBe(original.model.media?.length);
      for (const row of [9,11,13,15,17,19,21,23,25]) expect(sheet.getCell(`B${row}`).style).toEqual(source.getCell(`B${row}`).style);
    }
    const persisted = await prisma.asset.findUniqueOrThrow({where: {assetId: BigInt(asset.assetId)}, include: {assetTransactions: true}});
    expect(persisted.assetStatus).toBe("IN_STOCK");
    expect(persisted.assetTransactions).toHaveLength(2);
  });
});
