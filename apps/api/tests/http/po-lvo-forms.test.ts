import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { buildApplication } from "../../src/server.js";
import { prepareTestDatabase } from "../helpers/prepare-test-database.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";
import { createFinanceClerkSessionCookie } from "../helpers/finance-clerk-test.js";
import ExcelJS from "exceljs";

describe("PO/LVO forms", () => {
  const stamp = Date.now();
  let app: ReturnType<typeof buildApplication>["app"];
  let prisma: ReturnType<typeof buildApplication>["prisma"];
  let cookie: string;
  let vendorId: string;
  let employeeId: string;
  const headers = () => sessionRequestHeaders(cookie);
  const orders = "/api/v1/purchase-orders";
  const report = "/api/v1/reports/purchase-orders";
  const input = (name: string, orderType: "PO" | "LVO" = "PO") => ({
    orderType, poNumber: `FORMS-${stamp}-${name}`, vendorId, poDate: "2026-12-16", currency: "PKR",
    expenseType: orderType === "PO" ? "OPEX" : "CAPEX", plant: orderType === "PO" ? "P001" : "P002",
    prNumber: "PR-REUSED-01", approvedBy: "Test Approver", glAccountOrCostCenter: "GL-01",
    orderNetwork: "NET-A",
    lines: [
      { lineNumber: 1, description: "Power cables", lineType: "goods", unitOfMeasure: "EA", quantity: "2", unitPrice: "10.10" },
      { lineNumber: 2, description: "Installation", lineType: "service", unitOfMeasure: "AU", quantity: "0.5", unitPrice: "19.99" },
    ],
  });
  const create = (name: string, type: "PO" | "LVO" = "PO", extra = {}) =>
    request(app).post(type === "PO" ? orders : "/api/v1/low-value-orders")
      .set(headers()).send({ ...input(name, type), ...extra });

  beforeAll(async () => {
    await prepareTestDatabase();
    ({ app, prisma } = buildApplication());
    cookie = await loginAsAdmin(app);
    vendorId = (await request(app).post("/api/v1/vendors").set(headers())
      .send({ vendorName: `Forms Supplier ${stamp}` }).expect(201)).body.data.vendorId;
    employeeId = (await request(app).post("/api/v1/employees").set(headers())
      .send({ employeeNumber: `FORMS-E-${stamp}`, fullName: `Forms Requisitioner ${stamp}` }).expect(201)).body.data.employeeId;
  });

  it("reuses employee lookup and persists separate PO and LVO form details with exact totals", async () => {
    for (const search of [`FORMS-E-${stamp}`, `Forms Requisitioner ${stamp}`]) {
      const lookup = await request(app).get("/api/v1/employees/lookup").query({ search }).set(headers()).expect(200);
      expect(lookup.body.data[0].employeeId).toBe(employeeId);
    }
    for (const type of ["PO", "LVO"] as const) {
      const po = (await create(type, type, { requisitionerId: employeeId }).expect(201)).body.data;
      const saved = (await request(app).get(`${orders}/${po.purchaseOrderId}`).set(headers()).expect(200)).body.data;
      expect(saved).toMatchObject({
        ...Object.fromEntries(Object.entries(input(type, type)).filter(([key]) => key !== "lines" && key !== "poDate")),
        status: "APPROVED", totalAmount: "30.2", requisitioner: { employeeId },
      });
      expect(saved.lines[1]).toMatchObject({ lineSubtotal: "10", unitOfMeasure: "AU" });
    }
    await create("PO", "LVO").expect(409);
    await create("BAD-CURRENCY", "PO", { currency: "1A2" }).expect(422);
    await create("BAD-PLANT", "PO", { plant: "P099" }).expect(422);
    await create("BAD-EXPENSE", "PO", { expenseType: "OTHER" }).expect(422);
    await create("BAD-QTY", "PO", { lines: [{ ...input("x").lines[0], quantity: "1.23456" }] }).expect(422);
    await create("BAD-TOTAL", "PO", {
      lines: [{ ...input("x").lines[0], quantity: "10000000000000", unitPrice: "1000000000000" }],
    }).expect(422);
    expect(await prisma.purchaseOrder.count({ where: { poNumber: input("BAD-TOTAL").poNumber } })).toBe(0);
  });

  it("edits unused orders and lines, clears stale FX, and audits deletion", async () => {
    const po = (await create("EDIT", "PO", { fxRateToUsd: 0.0035, fxRateDate: "2026-12-16", fxRateSource: "Test" }).expect(201)).body.data;
    const url = `${orders}/${po.purchaseOrderId}`;
    const lineId = po.lines[0].purchaseOrderLineId;
    const updated = await request(app).patch(`${url}/lines/${lineId}`).set(headers())
      .send({ quantity: "3", unitPrice: "0.10" }).expect(200);
    expect(updated.body.data.totalAmount).toBe("10.3");
    expect(updated.body.data.lines[0].lineSubtotal).toBe("0.3");
    const changed = await request(app).patch(url).set(headers())
      .send({ currency: "eur", prNumber: "", approvedBy: "Updated approver" }).expect(200);
    expect(changed.body.data).toMatchObject({
      currency: "EUR", prNumber: null, fxRateToUsd: null, fxRateDate: null, fxRateSource: null,
      usdEquivalentAmount: null, status: "APPROVED", approvedBy: "Updated approver",
    });
    await request(app).delete(url).expect(401);
    await request(app).delete(url).set(headers()).expect(200);
    await request(app).get(url).set(headers()).expect(404);
    expect(await prisma.auditLog.count({
      where: { action: "purchase_order.delete", targetId: po.purchaseOrderId, result: "success" },
    })).toBe(1);
  });

  it("retains an inactive requisitioner and rejects selecting inactive employees", async () => {
    const person = await prisma.employee.create({ data: { employeeNumber: `FORM-INACTIVE-${stamp}`, fullName: "Inactive Test" } });
    const po = (await create("INACTIVE", "PO", { requisitionerId: String(person.employeeId) }).expect(201)).body.data;
    await prisma.employee.update({ where: { employeeId: person.employeeId }, data: { isActive: false } });
    const url = `${orders}/${po.purchaseOrderId}`;
    const saved = await request(app).patch(url).set(headers())
      .send({ requisitionerId: String(person.employeeId), approvedBy: "Approved manually" }).expect(200);
    expect(saved.body.data.requisitioner.fullName).toBe("Inactive Test");
    await create("INACTIVE-NEW", "PO", { requisitionerId: String(person.employeeId) }).expect(422);
  });

  it("blocks linked deletion, financial header edits and line changes while saving reference edits", async () => {
    const po = (await create("LINKED").expect(201)).body.data;
    const url = `${orders}/${po.purchaseOrderId}`;
    const invoice = (await request(app).post("/api/v1/invoices").set(headers())
      .send({ invoiceNumber: `FORMS-INV-${stamp}`, purchaseOrderId: po.purchaseOrderId,
        invoiceDate: "2026-12-16", invoiceAmount: 10 }).expect(201)).body.data;
    await request(app).delete(url).set(headers()).expect(409);
    for (const change of [{ currency: "USD" }, { plant: "P002" }, { expenseType: "CAPEX" }, { glAccountOrCostCenter: "GL-02" }]) {
      await request(app).patch(url).set(headers()).send(change).expect(409);
    }
    await request(app).patch(`${url}/lines/${po.lines[0].purchaseOrderLineId}`)
      .set(headers()).send({ quantity: "5" }).expect(409);
    await request(app).post(`${url}/lines`).set(headers()).send({ ...input("x").lines[0], lineNumber: 3 }).expect(409);
    await request(app).delete(`${url}/lines/${po.lines[0].purchaseOrderLineId}`).set(headers()).expect(409);
    const updated = await request(app).patch(url).set(headers()).send({ prNumber: "REVISED-PR" }).expect(200);
    expect(updated.body.data).toMatchObject({ prNumber: "REVISED-PR", totalAmount: po.totalAmount, currency: "PKR" });
    expect(await prisma.invoice.findUniqueOrThrow({ where: { invoiceId: BigInt(invoice.invoiceId) } }))
      .toMatchObject({ currency: "PKR", purchaseOrderId: BigInt(po.purchaseOrderId) });
  });

  it("protects inventory even when the asset has only a line-level PO link", async () => {
    const po = (await create("ASSET-LINK").expect(201)).body.data;
    const asset = await request(app).post("/api/v1/assets").set(headers())
      .send({ assetCode: `FORMS-ASSET-${stamp}`, assetName: "Linked test asset", purchaseOrderLineId: po.lines[0].purchaseOrderLineId }).expect(201);
    const detail = await request(app).get(`/api/v1/assets/${asset.body.data.assetId}`).set(headers()).expect(200);
    expect(detail.body.data.linkedPoNumber).toBe(po.poNumber);
    const blocked = await request(app).delete(`${orders}/${po.purchaseOrderId}`).set(headers()).expect(409);
    expect(blocked.body.error.message).toContain("fixed assets");
  });

  it("keeps attached documents and enforces the current order management permission", async () => {
    const po = (await create("DOCUMENT").expect(201)).body.data;
    const url = `${orders}/${po.purchaseOrderId}`;
    const withoutOrderManagement = sessionRequestHeaders(await createFinanceClerkSessionCookie());
    await request(app).delete(url).set(withoutOrderManagement).expect(403);
    await request(app).patch(`${url}/lines/${po.lines[0].purchaseOrderLineId}`)
      .set(withoutOrderManagement).send({ quantity: "3" }).expect(403);
    await request(app).post("/api/v1/documents/uploads").set(headers()).send({
      ownerType: "purchase_order", ownerId: `0${po.purchaseOrderId}`,
      originalFileName: "test-order.txt", mimeType: "text/plain", contentBase64: Buffer.from("test attachment").toString("base64"),
    }).expect(201);
    const blocked = await request(app).delete(url).set(headers()).expect(409);
    expect(blocked.body.error.message).toContain("documents");
    expect(await prisma.documentLink.count({ where: { ownerType: "purchase_order", ownerId: po.purchaseOrderId } })).toBe(1);
  });

  it("keeps the legacy register contract and exports detailed rows in all formats", async () => {
    const po = (await create("REPORT", "LVO", { requisitionerId: employeeId }).expect(201)).body.data;
    const legacy = await request(app).get(report).set(headers()).expect(200);
    expect(legacy.body.data.header).toEqual(["poNumber", "vendor", "orderType", "status", "totalAmount", "currency", "validUntil"]);
    const formatUrl = `${report}?detail=lines&orderType=LVO&search=${po.poNumber}`;
    const detailed = await request(app).get(formatUrl).set(headers()).expect(200);
    const rows = detailed.body.data.rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(expect.arrayContaining([
      "LVO", "PR-REUSED-01", "2026-12-16", "CAPEX", "P002", "Power cables", "EA", "10.1", "20.2",
      "GL-01", "NET-A", "Test Approver", `Forms Requisitioner ${stamp} (FORMS-E-${stamp})`,
    ]));
    const csv = await request(app).get(`${formatUrl}&format=csv`).set(headers()).expect(200);
    expect(csv.text).toContain("Power cables");
    const binary = (format: string) => request(app).get(`${formatUrl}&format=${format}`).set(headers())
      .buffer(true).parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => done(null, Buffer.concat(chunks)));
      }).expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await binary("xlsx")).body);
    expect(JSON.stringify(workbook.worksheets[0]?.model)).toContain(po.poNumber);
    expect((await binary("pdf")).body.toString("ascii", 0, 4)).toBe("%PDF");
  });
});
