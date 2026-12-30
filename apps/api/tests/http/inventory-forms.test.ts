import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import request from "supertest";
import ExcelJS from "exceljs";
import { buildApplication } from "../../src/server.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";

function reportRow(report: { header: string[]; rows: string[][] }, column: string, value: string) {
  const position = report.header.indexOf(column);
  const row = report.rows.find((record) => record[position] === value);
  expect(row).toBeDefined();
  return Object.fromEntries(report.header.map((key, index) => [key, row![index]]));
}

function binaryReport(app: ReturnType<typeof buildApplication>["app"], path: string, headers: ReturnType<typeof sessionRequestHeaders>) {
  return request(app).get(path).set(headers).buffer(true).parse((res, done) => {
    const chunks: Buffer[] = [];
    res.on("data", (chunk: Buffer) => chunks.push(chunk));
    res.on("end", () => done(null, Buffer.concat(chunks)));
  }).expect(200);
}

function printedPdfText(pdf: Buffer) {
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  const contents = [...pdf.toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
    .map((stream) => inflateSync(Buffer.from(stream[1]!, "latin1")).toString("latin1")).join("\n");
  return [...contents.matchAll(/\[([^\]]+)\]\s*TJ/g)]
    .flatMap((line) => [...line[1]!.matchAll(/<([\da-f]+)>/gi)].map((part) => Buffer.from(part[1]!, "hex").toString("latin1")))
    .join("").replace(/\s+/g, "");
}

describe("Inventory Forms", () => {
  it("posts and views serialized movements with linked context and employee-scoped return selection", async () => {
    const { app, prisma } = buildApplication();
    const headers = sessionRequestHeaders(await loginAsAdmin(app));
    const tag = String(Date.now());
    const employee = await prisma.employee.create({
      data: { employeeNumber: "INV-" + tag, fullName: "Inventory Tester", department: "Field IT", designation: "Technician" },
    });
    const other = await prisma.employee.create({
      data: { employeeNumber: "INV-OTHER-" + tag, fullName: "Other Holder", department: "Field IT" },
    });
    await prisma.asset.createMany({
      data: Array.from({ length: 101 }, (_, i) => ({
        assetCode: `A-INV-${tag}-${i}`,
        assetName: "Unrelated holding",
        assetStatus: "ISSUED",
        currentAssigneeEmployeeId: other.employeeId,
      })),
    });
    const vendor = await prisma.vendor.create({ data: { vendorName: "Inventory Test Vendor " + tag } });
    const orderData = { vendorId: vendor.vendorId, poDate: new Date(), totalAmount: 10, currency: "USD", status: "OPEN" };
    const order = await prisma.purchaseOrder.create({ data: { ...orderData, poNumber: "INV-PO-" + tag } });
    const differentOrder = await prisma.purchaseOrder.create({ data: { ...orderData, poNumber: "INV-OTHER-PO-" + tag } });
    const line = await prisma.purchaseOrderLine.create({
      data: { purchaseOrderId: order.purchaseOrderId, lineNumber: 1, description: "Rugged laptop", lineType: "MATERIAL", quantity: 1, unitPrice: 10, lineSubtotal: 10 },
    });
    const asset = await prisma.asset.create({
      data: { assetCode: "ZZ-INV-" + tag, assetName: "Laptop", assetStatus: "IN_STOCK",
        purchaseOrderId: order.purchaseOrderId, purchaseOrderLineId: line.purchaseOrderLineId },
    });
    const conflicted = await prisma.asset.create({
      data: { assetCode: "INV-CONFLICT-" + tag, assetName: "Conflict fixture", assetStatus: "IN_STOCK",
        purchaseOrderId: differentOrder.purchaseOrderId, purchaseOrderLineId: line.purchaseOrderLineId },
    });
    const prefix = "/api/v1";
    const conflict = await request(app).get(prefix + "/assets").query({ search: conflicted.assetCode }).set(headers).expect(200);
    expect(conflict.body.data[0]).toMatchObject({ linkedPoNumber: null, purchaseOrderConflict: true });
    const payload = {
      employeeId: String(employee.employeeId),
      referenceNumber: "INV-ISS-" + tag,
      location: "Field Store B",
      assets: [{ assetId: String(asset.assetId), conditionNotes: "Working on issue" }],
    };
    const issued = await request(app).post(prefix + "/asset-issuances").set(headers).send(payload).expect(201);
    const documentId = issued.body.data.documentId;
    await request(app).post(prefix + "/asset-issuances").set(headers).send(payload).expect(409);
    const view = await request(app).get(prefix + "/asset-issuances/" + documentId).set(headers).expect(200);
    expect(view.body.data).toMatchObject({
      location: payload.location,
      receivingDepartment: employee.department,
      employee: { employeeNumber: employee.employeeNumber, fullName: employee.fullName, designation: employee.designation },
      lines: [{ asset: { assetCode: asset.assetCode, itemDescription: line.description, linkedPoNumber: order.poNumber }, transaction: { conditionNotes: "Working on issue" } }],
    });
    const eligible = await request(app).get(prefix + "/assets").query({
      status: "ISSUED", assigneeEmployeeId: String(employee.employeeId), pageSize: 20,
    }).set(headers).expect(200);
    expect(eligible.body.data.map((row: { assetId: string }) => row.assetId)).toEqual([String(asset.assetId)]);
    const returned = await request(app).post(prefix + "/asset-returns").set(headers).send({
      ...payload, referenceNumber: "INV-RET-" + tag,
      assets: [{ assetId: String(asset.assetId), conditionNotes: "Returned intact" }],
    }).expect(201);
    const holder = await request(app).get(prefix + "/assets/" + asset.assetId + "/current-holder").set(headers).expect(200);
    expect(holder.body.data).toMatchObject({ assetStatus: "IN_STOCK", holder: null });
    const history = await request(app).get(prefix + "/assets/" + asset.assetId + "/history").set(headers).expect(200);
    expect(history.body.data.map((row: { transactionType: string }) => row.transactionType)).toEqual(["ISSUE", "RETURN"]);
    const audit = await prisma.auditLog.findMany({
      where: { targetType: "asset_movement_document", targetId: { in: [documentId, returned.body.data.documentId] } },
    });
    expect(audit.map(({ action }) => action).sort()).toEqual(["asset.issue", "asset.return"]);
    const report = await request(app).get(prefix + "/reports/asset-movements").set(headers).expect(200);
    expect(reportRow(report.body.data, "referenceNumber", payload.referenceNumber)).toMatchObject({
      employeeNumber: employee.employeeNumber, location: payload.location,
      itemDescription: line.description, poNumber: order.poNumber, conditionNotes: "Working on issue",
    });
    expect(reportRow(report.body.data, "referenceNumber", "INV-RET-" + tag)).toMatchObject({
      receivingDepartment: "",
      department: employee.department,
    });
    const pdf = await binaryReport(app, prefix + "/reports/asset-movements?format=pdf", headers);
    const printed = printedPdfText(pdf.body);
    for (const value of ["receivingDepartment", order.poNumber, "Workingonissue", "Returnedintact"]) expect(printed).toContain(value);
  });

  it("uses the stock ledger for issue, partial return, saved view, report and over-return validation", async () => {
    const { app, prisma } = buildApplication();
    const headers = sessionRequestHeaders(await loginAsAdmin(app));
    const tag = String(Date.now());
    const employee = await prisma.employee.create({
      data: { employeeNumber: "STOCK-INV-" + tag, fullName: "Stock Tester", department: "Store", designation: "Engineer" },
    });
    const prefix = "/api/v1";
    const vendor = await prisma.vendor.create({ data: { vendorName: `Stock vendor ${tag}` } });
    const order = await prisma.purchaseOrder.create({
      data: { vendorId: vendor.vendorId, poNumber: `STOCK-PO-${tag}`, poDate: new Date(), totalAmount: 25, currency: "USD", status: "OPEN" },
    });
    const created = await request(app).post(prefix + "/non-asset-stock-items").set(headers).send({
      stockCode: "INV-CABLE-" + tag, itemName: "LAN cable", unitOfMeasure: "METER", quantityOnHand: 25, notes: "Category 6 cable",
      purchaseOrderId: String(order.purchaseOrderId),
    }).expect(201);
    const unlinked = await request(app).post(prefix + "/non-asset-stock-items").set(headers).send({
      stockCode: "INV-NO-PO-" + tag, itemName: "Unlinked cable", unitOfMeasure: "METER", quantityOnHand: 1,
    }).expect(201);
    const id = created.body.data.stockItemId;
    const itemPath = prefix + "/non-asset-stock-items/" + id;
    const openingMovement = await prisma.nonAssetStockMovement.findFirstOrThrow({
      where: { stockItemId: BigInt(id), movementType: "INITIAL_STOCK" },
    });
    await request(app).get(itemPath + "/movements/" + openingMovement.movementId).set(headers).expect(404);
    const payload = {
      employeeId: String(employee.employeeId), quantity: 10, department: "Store",
      location: "Portable Site 4", conditionNotes: "Unused", referenceReason: "INV-STOCK-" + tag,
      idempotencyKey: "inventory-stock-" + tag,
    };
    const issued = await request(app).post(itemPath + "/movements/issue").set(headers).send(payload).expect(201);
    expect(issued.body.data.item.quantityAvailable).toBe(15);
    const replay = await request(app).post(itemPath + "/movements/issue").set(headers).send(payload).expect(201);
    expect(replay.body.data.movement).toMatchObject({ movementId: issued.body.data.movement.movementId });
    expect(replay.body.data.movement.performedByUser).not.toHaveProperty("passwordHash");
    const returned = await request(app).post(itemPath + "/movements/return").set(headers).send({
      ...payload, quantity: 3, conditionNotes: "Good", idempotencyKey: "inventory-return-" + tag,
    }).expect(201);
    expect(returned.body.data.item.quantityAvailable).toBe(18);
    const transferId = returned.body.data.movement.movementId;
    const saved = await request(app).get(itemPath + "/movements/" + transferId).set(headers).expect(200);
    expect(saved.body.data).toMatchObject({
      item: { itemName: "LAN cable", notes: "Category 6 cable", unitOfMeasure: "METER", purchaseOrder: { poNumber: order.poNumber } },
      movement: { quantity: 3, movementType: "RETURN", location: payload.location, conditionNotes: "Good",
        employee: { employeeNumber: employee.employeeNumber, designation: employee.designation } },
    });
    const eligible = await request(app).get(prefix + "/non-asset-stock-items").set(headers).query({
      outstandingForEmployeeId: String(employee.employeeId),
    }).expect(200);
    expect(eligible.body.data).toMatchObject([{ stockItemId: id, outstandingForEmployee: "7" }]);
    await request(app).post(itemPath + "/movements/return").set(headers).send({
      employeeId: payload.employeeId, quantity: 8,
    }).expect(422);
    const report = await request(app).get(prefix + "/reports/non-asset-stock-ledger").set(headers).expect(200);
    expect(reportRow(report.body.data, "referenceReason", payload.referenceReason)).toMatchObject({
      location: payload.location, itemDescription: "Category 6 cable", employeeNumber: employee.employeeNumber, poNumber: order.poNumber,
    });
    expect(reportRow(report.body.data, "stockCode", unlinked.body.data.stockCode)).toHaveProperty("poNumber", "");
    const csv = await request(app).get(prefix + "/reports/non-asset-stock-ledger?format=csv").set(headers).expect(200);
    expect(csv.text.split(/\r?\n/).find((line) => line.includes(payload.referenceReason))).toContain(order.poNumber);
    const download = (format: string) => binaryReport(app, prefix + "/reports/non-asset-stock-ledger?format=" + format, headers);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await download("xlsx")).body);
    const sheet = workbook.worksheets[0]!;
    const poColumn = sheet.getRow(3).values as string[];
    const matchedRows = sheet.getRows(4, sheet.rowCount - 3)?.filter((row) =>
      (row.values as string[]).includes(payload.referenceReason));
    expect(matchedRows?.map((row) => row.getCell(poColumn.indexOf("poNumber")).text)).toEqual([order.poNumber, order.poNumber]);
    const printed = printedPdfText((await download("pdf")).body);
    for (const value of ["poNumber", order.poNumber, "conditionNotes", "PortableSite4"]) expect(printed).toContain(value);
    const audit = await prisma.auditLog.findMany({ where: { targetType: "non_asset_stock_item", targetId: id } });
    expect(audit.filter(({ action }) => action === "non_asset_stock.issue" || action === "non_asset_stock.return")).toHaveLength(2);
  });
});
