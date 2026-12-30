import { describe, expect, it } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { buildApplication } from "../../src/server.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";
import { generateSessionToken, hashSessionToken } from "../../src/shared/auth/session-token.js";

const api = "/api/v1";

describe("Inventory Form corrections", () => {
  it("preserves serialized history, corrects matching fields and reverses only the latest custody event", async () => {
    const { app, prisma } = buildApplication();
    const headers = sessionRequestHeaders(await loginAsAdmin(app));
    const tag = randomUUID();
    const employee = await prisma.employee.create({ data: {
      employeeNumber: `FC-${tag}`, fullName: "Form correction tester", department: "IT",
      designation: "Technician",
    } });
    const vendor = await prisma.vendor.create({ data: { vendorName: "Form correction supplier" } });
    const order = await prisma.purchaseOrder.create({ data: {
      vendorId: vendor.vendorId, poNumber: `FC-LVO-${tag}`, orderType: "LVO",
      poDate: new Date(), totalAmount: 100, status: "OPEN", currency: "USD",
    } });
    const line = await prisma.purchaseOrderLine.create({ data: {
      purchaseOrderId: order.purchaseOrderId, lineNumber: 1, lineType: "MATERIAL",
      description: "Field laptop description", quantity: 1, unitPrice: 100, lineSubtotal: 100,
    } });
    const asset = await prisma.asset.create({ data: {
      assetCode: `FC-ASSET-${tag}`, assetName: "Field laptop", assetStatus: "IN_STOCK",
      purchaseOrderId: order.purchaseOrderId, purchaseOrderLineId: line.purchaseOrderLineId,
    } });
    const second = await prisma.asset.create({ data: {
      assetCode: `FC-OTHER-${tag}`, assetName: "Field monitor", assetStatus: "IN_STOCK",
    } });
    const issue = {
      idempotencyKey: `ISS-${tag}`, employeeId: String(employee.employeeId), location: "Field 1",
      referenceNumber: `PAIR-${tag}`,
      assets: [{ assetId: String(asset.assetId), conditionNotes: "Good" }, { assetId: String(second.assetId) }],
    };
    const issuance = (await request(app).post(api + "/asset-issuances").set(headers).send(issue).expect(201)).body.data;
    const issuanceUrl = api + "/asset-issuances/" + issuance.documentId;
    await request(app).post(api + "/asset-issuances").set(headers).send({ ...issue, idempotencyKey: undefined }).expect(409);

    const perm = await prisma.permission.findUniqueOrThrow({ where: { permissionKey: "assets.read" } });
    const viewer = await prisma.user.create({ data: {
      username: `forms-read-${tag}`, passwordHash: "unused", displayName: "Inventory read-only",
      userRoles: { create: { role: { create: { roleKey: `forms-read-${tag}`, displayName: "Inventory read",
        rolePermissions: { create: { permissionId: perm.permissionId } } } } } },
    } });
    const token = generateSessionToken();
    await prisma.session.create({ data: { userId: viewer.userId, tokenHash: hashSessionToken(token), expiresAt: new Date(Date.now() + 3600000) } });
    const readHeaders = { ...headers, Cookie: "", Authorization: `Bearer ${token}` };
    await request(app).get(issuanceUrl).set(readHeaders).expect(200);
    await request(app).patch(issuanceUrl).set(readHeaders).send({ location: "Denied" }).expect(403);
    await request(app).delete(issuanceUrl).set(readHeaders).expect(403);

    const correction = { location: "Remote room / 12", receivingDepartment: "Field IT", referenceNumber: `REVISED-${tag}`,
      conditions: [{ assetId: String(asset.assetId), conditionNotes: "Inspected" }] };
    await request(app).patch(issuanceUrl).set(headers).send({ ...correction, employeeId: "1" }).expect(422);
    await request(app).patch(issuanceUrl).set(headers).send(correction).expect(200);
    const edited = (await request(app).get(issuanceUrl).set(headers).expect(200)).body.data;
    expect(edited).toMatchObject({
      occurredAt: issuance.occurredAt, employee: { employeeNumber: employee.employeeNumber, designation: "Technician" },
      location: correction.location, receivingDepartment: correction.receivingDepartment, referenceNumber: correction.referenceNumber,
      processedByUser: issuance.processedByUser,
      lines: [{ asset: { assetCode: asset.assetCode, linkedPoNumber: order.poNumber, itemDescription: line.description },
        transaction: { conditionNotes: "Inspected", receivingDepartment: "Field IT", referenceNumber: correction.referenceNumber } }, {}],
    });
    const listing = await request(app).get(api + "/asset-issuances").query({ search: asset.assetCode }).set(headers).expect(200);
    expect(listing.body.data[0].documentId).toBe(issuance.documentId);
    const holder = async (id: bigint) => (await request(app).get(`${api}/assets/${id}/current-holder`).set(headers).expect(200)).body.data;
    expect(await holder(asset.assetId)).toMatchObject({ assetStatus: "ISSUED", holder: { employeeNumber: employee.employeeNumber } });
    const returnPayload = { ...issue, idempotencyKey: "RET-" + tag, referenceNumber: "RETURN-" + tag, assets: [issue.assets[0]] };
    const returned = (await request(app).post(api + "/asset-returns").set(headers).send(returnPayload).expect(201)).body.data;
    const returnUrl = api + "/asset-returns/" + returned.documentId;
    expect(await holder(asset.assetId)).toMatchObject({ assetStatus: "IN_STOCK", holder: null });
    await request(app).patch(returnUrl).set(headers).send({ location: "Returns desk",
      conditions: [{ assetId: String(asset.assetId), conditionNotes: "Checked on return" }] }).expect(200);
    await request(app).delete(issuanceUrl).set(headers).expect(409);
    expect(await holder(second.assetId)).toMatchObject({ assetStatus: "ISSUED" });
    const report = await request(app).get(api + "/reports/asset-movements").query({ format: "csv" }).set(headers).expect(200);
    expect(report.text).toContain("Checked on return");
    const official = await request(app).get(returnUrl + "/official-xlsx").set(headers).expect(200);
    expect(official.headers["content-type"]).toContain("spreadsheetml");

    await request(app).delete(returnUrl).set(headers).expect(200);
    await request(app).get(returnUrl).set(headers).expect(404);
    await request(app).get(returnUrl + "/official-xlsx").set(headers).expect(404);
    expect(await holder(asset.assetId)).toMatchObject({ assetStatus: "ISSUED", holder: { employeeNumber: employee.employeeNumber } });
    await request(app).post(api + "/asset-returns").set(headers).send(returnPayload).expect(409);
    await request(app).delete(issuanceUrl).set(headers).expect(200);
    await request(app).post(api + "/asset-issuances").set(headers).send(issue).expect(409);
    for (const id of [asset.assetId, second.assetId]) expect(await holder(id)).toMatchObject({ assetStatus: "IN_STOCK", holder: null });
    const history = await request(app).get(`${api}/assets/${asset.assetId}/history`).set(headers).expect(200);
    expect(history.body.data).toHaveLength(2);
    expect(history.body.data.every((row: { movementDocument: { voidedAt: string } }) => row.movementDocument.voidedAt)).toBe(true);
    const finalReport = await request(app).get(api + "/reports/asset-movements").query({ format: "csv" }).set(headers).expect(200);
    expect(finalReport.text).not.toContain(correction.referenceNumber);
    expect(finalReport.text).not.toContain(returnPayload.referenceNumber);
    expect(await prisma.auditLog.count({ where: {
      targetType: "asset_movement_document", targetId: { in: [issuance.documentId, returned.documentId] },
      action: { in: ["asset.movement.update", "asset.movement.delete"] },
    } })).toBe(4);
  });

  it("enforces stock chronology and restores exact balances after corrections, concurrent edits and deletion", async () => {
    const { app, prisma } = buildApplication();
    const headers = sessionRequestHeaders(await loginAsAdmin(app));
    const tag = randomUUID();
    const employee = await prisma.employee.create({ data: {
      employeeNumber: "ST-" + tag, fullName: "Stock correction tester", department: "IT",
    } });
    const stock = (await request(app).post(api + "/non-asset-stock-items").set(headers).send({
      stockCode: `FC-ST-${tag}`, itemName: "Tester cable", unitOfMeasure: "EACH", quantityOnHand: 20,
    }).expect(201)).body.data;
    const path = api + "/non-asset-stock-items/" + stock.stockItemId;
    const payload = { employeeId: String(employee.employeeId), referenceReason: "STOCK-FORM-" + tag, location: "Stockroom 1" };
    const issue = { ...payload, quantity: 10, idempotencyKey: "ISSUE-" + tag };
    const issued = (await request(app).post(path + "/movements/issue").set(headers).send(issue).expect(201)).body.data.movement;
    const issueUrl = path + "/movements/" + issued.movementId;
    const returning = { ...payload, quantity: 4, idempotencyKey: "RETURN-" + tag };
    const returned = (await request(app).post(path + "/movements/return").set(headers).send(returning).expect(201)).body.data.movement;
    const returnUrl = path + "/movements/" + returned.movementId;
    const item = async () => (await request(app).get(path).set(headers).expect(200)).body.data;
    expect(await item()).toMatchObject({ quantityAvailable: 14, quantityIssuedOutstanding: 6 });
    await request(app).patch(issueUrl).set(headers).send({ quantity: "3" }).expect(409);
    await request(app).delete(issueUrl).set(headers).expect(409);
    await request(app).patch(issueUrl).set(headers).send({ location: "Revised site", conditionNotes: "Verified" }).expect(200);
    await request(app).patch(returnUrl).set(headers).send({ quantity: "10.0001" }).expect(422);
    expect(await item()).toMatchObject({ quantityAvailable: 14, quantityIssuedOutstanding: 6 });
    await request(app).patch(returnUrl).set(headers).send({ quantity: "3.1250", location: "Desk 7" }).expect(200);
    expect(await item()).toMatchObject({ quantityAvailable: 13.125, quantityIssuedOutstanding: 6.875 });
    const edits = await Promise.all(["4.25", "5.75"].map((quantity) =>
      request(app).patch(returnUrl).set(headers).send({ quantity }).expect(200)));
    expect(edits).toHaveLength(2);
    const saved = (await request(app).get(returnUrl).set(headers).expect(200)).body.data.movement;
    expect(saved.quantityAfter).toBe(10 + saved.quantity);
    expect(await item()).toMatchObject({ quantityAvailable: 10 + saved.quantity, quantityIssuedOutstanding: 10 - saved.quantity });
    const forms = await request(app).get(api + "/non-asset-stock-items/forms").query({ search: payload.referenceReason }).set(headers).expect(200);
    expect(forms.body.data).toHaveLength(2);
    for (const format of ["json", "csv", "xlsx", "pdf"]) {
      const report = await request(app).get(api + "/reports/non-asset-stock-ledger").query({ format }).set(headers).expect(200);
      if (format === "csv") expect(report.text).toContain("Revised site");
      if (format === "json") expect(JSON.stringify(report.body.data)).toContain(payload.referenceReason);
    }
    await request(app).delete(returnUrl).set(headers).expect(200);
    await request(app).delete(returnUrl).set(headers).expect(404);
    await request(app).post(path + "/movements/return").set(headers).send(returning).expect(409);
    expect(await item()).toMatchObject({ quantityAvailable: 10, quantityIssuedOutstanding: 10 });
    await request(app).patch(issueUrl).set(headers).send({ quantity: "20.0001" }).expect(422);
    await request(app).patch(issueUrl).set(headers).send({ quantity: "5.125" }).expect(200);
    expect(await item()).toMatchObject({ quantityAvailable: 14.875, quantityIssuedOutstanding: 5.125 });
    await request(app).delete(issueUrl).set(headers).expect(200);
    await request(app).post(path + "/movements/issue").set(headers).send(issue).expect(409);
    expect(await item()).toMatchObject({ quantityOnHand: 20, quantityAvailable: 20, quantityIssuedOutstanding: 0 });
    const archived = await prisma.nonAssetStockMovement.count({ where: { stockItemId: BigInt(stock.stockItemId), voidedAt: { not: null } } });
    expect(archived).toBe(2);
    const report = await request(app).get(api + "/reports/non-asset-stock-ledger").query({ format: "csv" }).set(headers).expect(200);
    expect(report.text).not.toContain(payload.referenceReason);
    expect(await prisma.auditLog.count({ where: {
      action: "stock.movement.delete", targetId: { in: [issued.movementId, returned.movementId] },
    } })).toBe(2);
  });
});
