import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { buildApplication } from "../../src/server.js";
import { prepareTestDatabase } from "../helpers/prepare-test-database.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";
import { createReadOnlySessionCookie, disconnectRbacTestDb } from "../helpers/rbac-test.js";
import { disconnectRoleTestDb, loginAsItStaff } from "../helpers/role-test-sessions.js";

/**
 * Phase 08 — every endpoint added in Phases 02–05 enforces RBAC server-side.
 * read-only user: employees.read only. IT Staff: operations without finance (no invoices.read, no jobs.run).
 */
describe("Phase 08 — RBAC on new endpoints", () => {
  let app: Express;
  let admin: string;
  let readOnly: string;
  let itStaff: string;
  let assetId: string;
  let contractId: string;
  let poId: string;
  let poNumber: string;
  let scheduleId: string;

  beforeAll(async () => {
    await prepareTestDatabase();
    app = buildApplication().app;
    admin = await loginAsAdmin(app);
    readOnly = await createReadOnlySessionCookie();
    itStaff = await loginAsItStaff();
    const ts = Date.now();
    const A = sessionRequestHeaders(admin);
    const vendor = await request(app).post("/api/v1/vendors").set(A).send({ vendorName: `RBAC8-${ts}` }).expect(201);
    const contract = await request(app)
      .post("/api/v1/contracts")
      .set(A)
      .send({ contractNumber: `RBAC8-C-${ts}`, vendorId: vendor.body.data.vendorId, startDate: "2026-01-01", expiryDate: "2027-01-01", contractValue: 5000, currency: "USD" })
      .expect(201);
    contractId = contract.body.data.contractId;
    poNumber = `RBAC8-PO-${ts}`;
    const po = await request(app)
      .post("/api/v1/purchase-orders")
      .set(A)
      .send({ orderType: "PO",
        poNumber,
        vendorId: vendor.body.data.vendorId,
        contractId,
        poDate: "2026-02-01",
        currency: "USD",
        lines: [{ lineNumber: 1, description: "AMC", lineType: "service", quantity: 1, unitPrice: 1500 }],
      })
      .expect(201);
    poId = po.body.data.purchaseOrderId;
    const asset = await request(app).post("/api/v1/assets").set(A).send({ assetCode: `RBAC8-A-${ts}`, assetName: "Probe" }).expect(201);
    assetId = asset.body.data.assetId;
    const s = await request(app)
      .post("/api/v1/maintenance-schedules")
      .set(A)
      .send({ title: "RBAC schedule", contractId, anchorDate: "2026-03-01" })
      .expect(201);
    scheduleId = s.body.data.scheduleId;
  }, 180_000);

  afterAll(async () => {
    await disconnectRbacTestDb();
    await disconnectRoleTestDb();
  });

  it("anonymous requests are rejected", async () => {
    await request(app).get("/api/v1/maintenance-schedules").expect(401);
    await request(app).get(`/api/v1/contracts/${contractId}/financial-summary`).expect(401);
    await request(app).get(`/api/v1/assets/${assetId}/status-history`).expect(401);
  });

  it("read-only user cannot read or change any of the new resources", async () => {
    const R = sessionRequestHeaders(readOnly);
    await request(app).get("/api/v1/maintenance-schedules").set(R).expect(403);
    await request(app).post("/api/v1/maintenance-schedules").set(R).send({ title: "x", contractId, anchorDate: "2026-01-01" }).expect(403);
    await request(app).post(`/api/v1/maintenance-schedules/${scheduleId}/complete`).set(R).send({ dueDate: "2026-03-01", completionDate: "2026-03-02" }).expect(403);
    await request(app).post(`/api/v1/assets/${assetId}/status`).set(R).send({ toStatus: "UNDER_MAINTENANCE" }).expect(403);
    await request(app).get(`/api/v1/contracts/${contractId}/financial-summary`).set(R).expect(403);
    await request(app).post("/api/v1/internal/jobs/maintenance/run").set(R).send({}).expect(403);
  });

  it("IT Staff manages schedules and asset status but cannot see contract financials or run jobs", async () => {
    const I = sessionRequestHeaders(itStaff);
    await request(app).get("/api/v1/maintenance-schedules").set(I).expect(200);
    await request(app).post(`/api/v1/assets/${assetId}/status`).set(I).send({ toStatus: "UNDER_MAINTENANCE" }).expect(200);
    await request(app).get(`/api/v1/contracts/${contractId}/financial-summary`).set(I).expect(403);
    await request(app).post("/api/v1/internal/jobs/maintenance/run").set(I).send({}).expect(403);
  });

  it("PO search hides money and the USD equivalent without invoice-finance permission", async () => {
    const hub = await request(app)
      .get(`/api/v1/search/purchase-orders/${poNumber}`)
      .set(sessionRequestHeaders(itStaff));
    // IT Staff holds search.read, so the hub is returned — with finance fields redacted.
    expect(hub.status).toBe(200);
    expect(hub.body.data.purchaseOrder.totalAmount).toBeUndefined();
    expect(hub.body.data.purchaseOrder.usdEquivalentAmount).toBeUndefined();
    expect(hub.body.data.budget).toBeNull();
    expect(hub.body.data.invoiceFinancials).toEqual([]);
    // the order type itself is not money and stays visible for operations
    expect(hub.body.data.purchaseOrder.orderType).toBe("PO");
    expect(String(poId)).toBeTruthy();
  });
});
