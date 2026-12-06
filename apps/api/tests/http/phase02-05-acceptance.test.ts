import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { buildApplication } from "../../src/server.js";
import { prepareTestDatabase } from "../helpers/prepare-test-database.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";
import { createUsdBudgetAllocation, postInvoiceToBudget } from "../helpers/finance-test.js";
import type { PrismaClient } from "@prisma/client";
import { UNITS_OF_MEASURE } from "../../src/shared/domain/inventory-units.js";

let app: Express;
let cookie: string;
let prismaClient: PrismaClient;
const getPrisma = () => prismaClient;
const H = () => sessionRequestHeaders(cookie);

async function vendor(ts: number, suffix = "") {
  const v = await request(app).post("/api/v1/vendors").set(H()).send({ vendorName: `P25V-${ts}${suffix}` }).expect(201);
  return v.body.data.vendorId as string;
}

describe("Phases 02–05 acceptance (assets, PO/LVO, contracts, quarterly maintenance)", () => {
  beforeAll(async () => {
    await prepareTestDatabase();
    const built = buildApplication();
    app = built.app;
    prismaClient = built.prisma;
    cookie = await loginAsAdmin(app);
  }, 180_000);

  describe("Phase 02 — Add Stock without Category, status changes", () => {
    it("creates an asset with no category and a manual unique code", async () => {
      const ts = Date.now();
      const a = await request(app)
        .post("/api/v1/assets")
        .set(H())
        .send({ assetCode: `nocat-${ts}`, assetName: "Router" })
        .expect(201);
      expect(a.body.data.assetCode).toBe(`NOCAT-${ts}`);
      await request(app)
        .post("/api/v1/assets")
        .set(H())
        .send({ assetCode: `NOCAT-${ts}`, assetName: "Duplicate" })
        .expect(409);
    });

    it("registers a non-asset stock item with no category", async () => {
      const ts = Date.now();
      const res = await request(app)
        .post("/api/v1/non-asset-stock-items")
        .set(H())
        .send({ stockCode: `NA-${ts}`, itemName: "Cable ties", quantityOnHand: 10, unitOfMeasure: UNITS_OF_MEASURE[0] });
      expect([200, 201]).toContain(res.status);
      expect(res.body.data.category ?? null).toBeNull();
    });

    it("update status / dispose / write-off with reason, history and audit; terminal is final", async () => {
      const ts = Date.now();
      const a = await request(app)
        .post("/api/v1/assets")
        .set(H())
        .send({ assetCode: `DSP-${ts}`, assetName: "Old printer" })
        .expect(201);
      const id = a.body.data.assetId as string;

      await request(app).post(`/api/v1/assets/${id}/status`).set(H()).send({ toStatus: "UNDER_MAINTENANCE" }).expect(200);
      const noReason = await request(app).post(`/api/v1/assets/${id}/status`).set(H()).send({ toStatus: "DISPOSED" });
      expect(noReason.status).toBe(422);
      await request(app)
        .post(`/api/v1/assets/${id}/status`)
        .set(H())
        .send({ toStatus: "DISPOSED", reason: "Beyond economical repair", effectiveDate: "2026-11-30" })
        .expect(200);
      await request(app).post(`/api/v1/assets/${id}/status`).set(H()).send({ toStatus: "IN_STOCK" }).expect(409);

      const hist = await request(app).get(`/api/v1/assets/${id}/status-history`).set(H()).expect(200);
      expect(hist.body.data.map((h: { toStatus: string }) => h.toStatus)).toEqual(
        expect.arrayContaining(["UNDER_MAINTENANCE", "DISPOSED"]),
      );
      const audits = await getPrisma().auditLog.count({ where: { action: "asset.status_change", targetId: id } });
      expect(audits).toBe(2);
    });

    it("an ISSUED asset cannot be disposed (custody must be returned first)", async () => {
      const ts = Date.now();
      const emp = await request(app)
        .post("/api/v1/employees")
        .set(H())
        .send({ employeeNumber: `E25-${ts}`, fullName: "Holder", department: "IT" })
        .expect(201);
      const a = await request(app).post("/api/v1/assets").set(H()).send({ assetCode: `ISS-${ts}`, assetName: "Laptop" }).expect(201);
      await request(app)
        .post("/api/v1/asset-issuances")
        .set(H())
        .send({ employeeId: emp.body.data.employeeId, referenceNumber: `ISS-${ts}`, assets: [{ assetId: a.body.data.assetId }] })
        .expect(201);
      await request(app)
        .post(`/api/v1/assets/${a.body.data.assetId}/status`)
        .set(H())
        .send({ toStatus: "WRITTEN_OFF", reason: "Lost" })
        .expect(409);
    });
  });

  describe("Phase 03 — Explicit PO / LVO types with saved totals", () => {
    it("preserves explicit PO type before and after crossing the former threshold", async () => {
      const ts = Date.now();
      const vendorId = await vendor(ts);
      const po = await request(app)
        .post("/api/v1/purchase-orders")
        .set(H())
        .send({ orderType: "PO", poNumber: `LVO-${ts}`, vendorId, poDate: "2026-11-01", currency: "USD" })
        .expect(201);
      expect(po.body.data.orderType).toBe("PO");
      const poId = po.body.data.purchaseOrderId as string;
      await request(app)
        .post(`/api/v1/purchase-orders/${poId}/lines`)
        .set(H())
        .send({ lineNumber: 1, description: "Toner", lineType: "goods", unitOfMeasure: "EA", quantity: 1, unitPrice: 1999.99 })
        .expect(200);
      let got = await request(app).get(`/api/v1/purchase-orders/${poId}`).set(H()).expect(200);
      expect(got.body.data.orderType).toBe("PO");
      expect(Number(got.body.data.totalAmount)).toBe(1999.99);

      await request(app)
        .post(`/api/v1/purchase-orders/${poId}/lines`)
        .set(H())
        .send({ lineNumber: 2, description: "Delivery", lineType: "service", quantity: 1, unitPrice: 0.01 })
        .expect(200);
      got = await request(app).get(`/api/v1/purchase-orders/${poId}`).set(H()).expect(200);
      expect(got.body.data.orderType).toBe("PO");
      expect(Number(got.body.data.usdEquivalentAmount)).toBe(2000);

      const lvoList = await request(app).get(`/api/v1/purchase-orders?orderType=PO&search=LVO-${ts}`).set(H()).expect(200);
      expect(lvoList.body.data.map((p: { poNumber: string }) => p.poNumber)).toContain(`LVO-${ts}`);
    });

    it("creates header + lines atomically; PKR needs a documented manual rate", async () => {
      const ts = Date.now();
      const vendorId = await vendor(ts, "-pkr");
      const noRate = await request(app)
        .post("/api/v1/purchase-orders")
        .set(H())
        .send({ orderType: "PO",
          poNumber: `PKR-${ts}`,
          vendorId,
          poDate: "2026-11-01",
          currency: "PKR",
          lines: [{ lineNumber: 1, description: "Service", lineType: "service", quantity: 1, unitPrice: 500000 }],
        })
        .expect(201);
      expect(noRate.body.data.orderType).toBe("PO");
      expect(Number(noRate.body.data.totalAmount)).toBe(500000);

      // A rate without date/source is refused.
      await request(app)
        .patch(`/api/v1/purchase-orders/${noRate.body.data.purchaseOrderId}`)
        .set(H())
        .send({ fxRateToUsd: 0.0036 })
        .expect(422);
      const withRate = await request(app)
        .patch(`/api/v1/purchase-orders/${noRate.body.data.purchaseOrderId}`)
        .set(H())
        .send({ fxRateToUsd: 0.0036, fxRateDate: "2026-11-01", fxRateSource: "Finance manual rate" })
        .expect(200);
      expect(withRate.body.data.orderType).toBe("PO");
      expect(Number(withRate.body.data.usdEquivalentAmount)).toBe(1800);
    });

    it("rejects duplicate line numbers in a create payload", async () => {
      const ts = Date.now();
      const vendorId = await vendor(ts, "-dup");
      await request(app)
        .post("/api/v1/purchase-orders")
        .set(H())
        .send({ orderType: "PO",
          poNumber: `DUPL-${ts}`,
          vendorId,
          poDate: "2026-11-01",
          currency: "USD",
          lines: [
            { lineNumber: 1, description: "A", lineType: "goods", quantity: 1, unitPrice: 1 },
            { lineNumber: 1, description: "B", lineType: "goods", quantity: 1, unitPrice: 1 },
          ],
        })
        .expect(422);
      expect(await getPrisma().purchaseOrder.count({ where: { poNumber: `DUPL-${ts}` } })).toBe(0);
    });
  });

  describe("Phase 04 — contract financials and invoice/contract linkage", () => {
    it("posted invoices consume the contract once; payments only change paid/outstanding", async () => {
      const ts = Date.now();
      const vendorId = await vendor(ts, "-ctr");
      const contract = await request(app)
        .post("/api/v1/contracts")
        .set(H())
        .send({ contractNumber: `CTR-${ts}`, vendorId, startDate: "2026-01-01", expiryDate: "2027-12-31", contractValue: 20000, currency: "USD" })
        .expect(201);
      const contractId = contract.body.data.contractId as string;
      const po = await request(app)
        .post("/api/v1/purchase-orders")
        .set(H())
        .send({ orderType: "PO",
          poNumber: `CPO-${ts}`,
          vendorId,
          contractId,
          poDate: "2026-02-01",
          currency: "USD",
          lines: [{ lineNumber: 1, description: "AMC", lineType: "service", quantity: 1, unitPrice: 20000 }],
        })
        .expect(201);
      const poId = po.body.data.purchaseOrderId as string;
      const { budgetId } = await createUsdBudgetAllocation(app, cookie, ts, 50000);

      const inv1 = await request(app)
        .post("/api/v1/invoices")
        .set(H())
        .send({ invoiceNumber: `CI1-${ts}`, purchaseOrderId: poId, invoiceDate: "2026-03-01", invoiceAmount: 5000 })
        .expect(201);
      const inv2 = await request(app)
        .post("/api/v1/invoices")
        .set(H())
        .send({ invoiceNumber: `CI2-${ts}`, purchaseOrderId: poId, invoiceDate: "2026-04-01", invoiceAmount: 3000 })
        .expect(201);
      await postInvoiceToBudget(app, cookie, inv1.body.data.invoiceId, budgetId);
      await postInvoiceToBudget(app, cookie, inv2.body.data.invoiceId, budgetId);
      await request(app)
        .post(`/api/v1/invoices/${inv1.body.data.invoiceId}/payments`)
        .set(H())
        .send({ amount: 2000, idempotencyKey: `ctr-pay-${ts}` })
        .expect(201);

      const fin = await request(app).get(`/api/v1/contracts/${contractId}/financial-summary`).set(H()).expect(200);
      expect(fin.body.data.postedInvoiced).toBe("8000.00");
      expect(fin.body.data.remainingUninvoiced).toBe("12000.00");
      expect(fin.body.data.paid).toBe("2000.00");
      expect(fin.body.data.outstanding).toBe("6000.00");

      const budget = await request(app).get(`/api/v1/budgets/${budgetId}/summary`).set(H()).expect(200);
      expect(Number(budget.body.data.committedUsd)).toBe(8000);
      expect(Number(budget.body.data.actualPaidUsd)).toBe(2000);
      expect(Number(budget.body.data.remainingUsd)).toBe(42000);

      // Phase 06 — PO search shows the same numbers (DEF-001: no committed+paid double count).
      const asset = await request(app)
        .post("/api/v1/assets")
        .set(H())
        .send({ assetCode: `CPA-${ts}`, assetName: "Switch", purchaseOrderId: poId, purchaseCost: 300 })
        .expect(201);
      await request(app)
        .post("/api/v1/maintenance-records")
        .set(H())
        .send({ assetId: asset.body.data.assetId, contractId, maintenanceType: "Fan swap", requestDate: "2026-05-01" })
        .expect(201);
      const hub = await request(app).get(`/api/v1/search/purchase-orders/CPO-${ts}`).set(H()).expect(200);
      const alloc = hub.body.data.budget.allocations[0];
      expect(alloc.allocationUtilizedUsd).toBe("8000.00");
      expect(alloc.allocationActualPaidUsd).toBe("2000.00");
      expect(alloc.allocationRemainingUsd).toBe("42000.00");
      expect(alloc.thisPoCommittedUsd).toBe("8000.00");
      expect(alloc.thisPoPaidUsd).toBe("2000.00");
      expect(hub.body.data.purchaseOrder.orderType).toBe("PO");
      expect(hub.body.data.purchaseOrder.assets[0].assetStatus).toBe("IN_STOCK");
      expect(Number(hub.body.data.purchaseOrder.assets[0].purchaseCost)).toBe(300);
      // record linked by BOTH asset and contract appears once
      const fanSwaps = hub.body.data.maintenance.filter((m: { maintenanceType: string }) => m.maintenanceType === "Fan swap");
      expect(fanSwaps).toHaveLength(1);
      expect(fanSwaps[0].maintenanceId).toBeDefined();
      expect(fanSwaps[0].requestDate.slice(0, 10)).toBe("2026-05-01");
    });

    it("posting above the PO total and the contract value warns (not blocks) and audits the warning", async () => {
      const ts = Date.now();
      const vendorId = await vendor(ts, "-ovr");
      const c = await request(app)
        .post("/api/v1/contracts")
        .set(H())
        .send({ contractNumber: `OVR-${ts}`, vendorId, startDate: "2026-01-01", expiryDate: "2027-12-31", contractValue: 100, currency: "USD" })
        .expect(201);
      const po = await request(app)
        .post("/api/v1/purchase-orders")
        .set(H())
        .send({ orderType: "PO",
          poNumber: `OVRPO-${ts}`,
          vendorId,
          contractId: c.body.data.contractId,
          poDate: "2026-02-01",
          currency: "USD",
          lines: [{ lineNumber: 1, description: "Item", lineType: "goods", quantity: 1, unitPrice: 100 }],
        })
        .expect(201);
      const inv = await request(app)
        .post("/api/v1/invoices")
        .set(H())
        .send({ invoiceNumber: `OVRI-${ts}`, purchaseOrderId: po.body.data.purchaseOrderId, invoiceDate: "2026-03-01", invoiceAmount: 150 })
        .expect(201);
      const { budgetId } = await createUsdBudgetAllocation(app, cookie, ts, 10000);
      const posted = await request(app)
        .post(`/api/v1/invoices/${inv.body.data.invoiceId}/post`)
        .set(H())
        .send({ budgetId })
        .expect(200);
      expect(posted.body.data.warnings).toHaveLength(2);
      expect(posted.body.data.warnings.join(" ")).toMatch(/exceed the PO total/);
      expect(posted.body.data.warnings.join(" ")).toMatch(/exceed the contract value/);
      const audit = await getPrisma().auditLog.findFirst({
        where: { action: "invoice.post", targetId: String(inv.body.data.invoiceId) },
      });
      expect((audit?.metadata as { warnings?: string[] } | null)?.warnings).toHaveLength(2);
    });

    it("rejects an invoice whose contract differs from the PO contract", async () => {
      const ts = Date.now();
      const vendorId = await vendor(ts, "-mm");
      const c1 = await request(app)
        .post("/api/v1/contracts")
        .set(H())
        .send({ contractNumber: `MM1-${ts}`, vendorId, startDate: "2026-01-01", expiryDate: "2026-12-31", currency: "USD" })
        .expect(201);
      const c2 = await request(app)
        .post("/api/v1/contracts")
        .set(H())
        .send({ contractNumber: `MM2-${ts}`, vendorId, startDate: "2026-01-01", expiryDate: "2026-12-31", currency: "USD" })
        .expect(201);
      const po = await request(app)
        .post("/api/v1/purchase-orders")
        .set(H())
        .send({ orderType: "PO", poNumber: `MMPO-${ts}`, vendorId, contractId: c1.body.data.contractId, poDate: "2026-02-01", currency: "USD" })
        .expect(201);
      await request(app)
        .post("/api/v1/invoices")
        .set(H())
        .send({
          invoiceNumber: `MMI-${ts}`,
          purchaseOrderId: po.body.data.purchaseOrderId,
          invoiceDate: "2026-03-01",
          invoiceAmount: 10,
          contractId: c2.body.data.contractId,
        })
        .expect(422);
    });
  });

  describe("Phase 05 — quarterly maintenance schedules", () => {
    it("advances by calendar quarters from the anchor; completion is idempotent; wrong period rejected", async () => {
      const ts = Date.now();
      const vendorId = await vendor(ts, "-mnt");
      const po = await request(app)
        .post("/api/v1/purchase-orders")
        .set(H())
        .send({ orderType: "PO", poNumber: `MNT-${ts}`, vendorId, poDate: "2026-01-01", currency: "USD" })
        .expect(201);
      const sched = await request(app)
        .post("/api/v1/maintenance-schedules")
        .set(H())
        .send({ title: "UPS quarterly service", purchaseOrderId: po.body.data.purchaseOrderId, anchorDate: "2026-01-31" })
        .expect(201);
      const sid = sched.body.data.scheduleId as string;
      expect(sched.body.data.nextDueDate.slice(0, 10)).toBe("2026-01-31");
      expect(sched.body.data.upcomingDueDates).toEqual(["2026-01-31", "2026-04-30", "2026-07-31", "2026-10-31"]);
      expect(String(sched.body.data.vendorId)).toBe(String(vendorId));

      await request(app)
        .post(`/api/v1/maintenance-schedules/${sid}/complete`)
        .set(H())
        .send({ dueDate: "2026-04-30", completionDate: "2026-02-02" })
        .expect(409);

      const first = await request(app)
        .post(`/api/v1/maintenance-schedules/${sid}/complete`)
        .set(H())
        .send({ dueDate: "2026-01-31", completionDate: "2026-02-03", cost: 150 })
        .expect(201);
      expect(first.body.data.replayed).toBe(false);
      expect(first.body.data.schedule.nextDueDate.slice(0, 10)).toBe("2026-04-30");

      const replay = await request(app)
        .post(`/api/v1/maintenance-schedules/${sid}/complete`)
        .set(H())
        .send({ dueDate: "2026-01-31", completionDate: "2026-02-03", cost: 150 })
        .expect(200);
      expect(replay.body.data.replayed).toBe(true);
      expect(replay.body.data.record.maintenanceId).toBe(first.body.data.record.maintenanceId);
      expect(await getPrisma().maintenanceRecord.count({ where: { scheduleId: BigInt(sid) } })).toBe(1);

      const second = await request(app)
        .post(`/api/v1/maintenance-schedules/${sid}/complete`)
        .set(H())
        .send({ dueDate: "2026-04-30", completionDate: "2026-05-02" })
        .expect(201);
      expect(second.body.data.schedule.nextDueDate.slice(0, 10)).toBe("2026-07-31");
    });

    it("pause / resume / end; an ended schedule cannot be reactivated and takes no completions", async () => {
      const ts = Date.now();
      const vendorId = await vendor(ts, "-end");
      const c = await request(app)
        .post("/api/v1/contracts")
        .set(H())
        .send({ contractNumber: `END-${ts}`, vendorId, startDate: "2026-01-01", expiryDate: "2030-12-31" })
        .expect(201);
      const s = await request(app)
        .post("/api/v1/maintenance-schedules")
        .set(H())
        .send({ title: "Chiller service", contractId: c.body.data.contractId, anchorDate: "2026-02-15" })
        .expect(201);
      const sid = s.body.data.scheduleId as string;
      const paused = await request(app).patch(`/api/v1/maintenance-schedules/${sid}`).set(H()).send({ status: "PAUSED" }).expect(200);
      expect(paused.body.data.dueState).toBe("INACTIVE");
      await request(app)
        .post(`/api/v1/maintenance-schedules/${sid}/complete`)
        .set(H())
        .send({ dueDate: "2026-02-15", completionDate: "2026-02-16" })
        .expect(409);
      await request(app).patch(`/api/v1/maintenance-schedules/${sid}`).set(H()).send({ status: "ACTIVE" }).expect(200);
      await request(app).patch(`/api/v1/maintenance-schedules/${sid}`).set(H()).send({ status: "ENDED" }).expect(200);
      await request(app).patch(`/api/v1/maintenance-schedules/${sid}`).set(H()).send({ status: "ACTIVE" }).expect(409);
      const audits = await getPrisma().auditLog.count({ where: { action: "maintenance_schedule.update", targetId: sid } });
      expect(audits).toBe(3);
    });

    it("requires a PO or contract and rejects a contract that is not the PO's contract", async () => {
      await request(app)
        .post("/api/v1/maintenance-schedules")
        .set(H())
        .send({ title: "Orphan", anchorDate: "2026-01-01" })
        .expect(422);
      const ts = Date.now();
      const vendorId = await vendor(ts, "-mx");
      const c = await request(app)
        .post("/api/v1/contracts")
        .set(H())
        .send({ contractNumber: `MX-${ts}`, vendorId, startDate: "2026-01-01", expiryDate: "2026-12-31" })
        .expect(201);
      const po = await request(app)
        .post("/api/v1/purchase-orders")
        .set(H())
        .send({ orderType: "PO", poNumber: `MXPO-${ts}`, vendorId, poDate: "2026-01-01", currency: "USD" })
        .expect(201);
      await request(app)
        .post("/api/v1/maintenance-schedules")
        .set(H())
        .send({ title: "Mismatch", purchaseOrderId: po.body.data.purchaseOrderId, contractId: c.body.data.contractId, anchorDate: "2026-01-01" })
        .expect(422);
    });

    it("reminder scan creates due/overdue notices once per period (deduplicated)", async () => {
      const ts = Date.now();
      const vendorId = await vendor(ts, "-rem");
      const c = await request(app)
        .post("/api/v1/contracts")
        .set(H())
        .send({ contractNumber: `REM-${ts}`, vendorId, startDate: "2026-01-01", expiryDate: "2030-12-31" })
        .expect(201);
      const s = await request(app)
        .post("/api/v1/maintenance-schedules")
        .set(H())
        .send({ title: "Generator service", contractId: c.body.data.contractId, anchorDate: "2026-03-10", reminderLeadDays: 14 })
        .expect(201);
      const sid = s.body.data.scheduleId as string;

      const run = () =>
        request(app).post("/api/v1/internal/jobs/maintenance/run").set(H()).send({ asOf: "2026-03-01T06:00:00.000Z" }).expect(200);
      await run();
      const count1 = await getPrisma().notificationEvent.count({ where: { entityType: "maintenance_schedule", entityId: sid } });
      expect(count1).toBeGreaterThanOrEqual(1);
      await run();
      const count2 = await getPrisma().notificationEvent.count({ where: { entityType: "maintenance_schedule", entityId: sid } });
      expect(count2).toBe(count1);
      const evt = await getPrisma().notificationEvent.findFirst({ where: { entityType: "maintenance_schedule", entityId: sid } });
      expect(evt?.eventType).toBe("MAINTENANCE_DUE");
    });
  });

  describe("DEF-003 / DEF-004 — link updates are no longer ignored", () => {
    it("maintenance record update re-links the contract", async () => {
      const ts = Date.now();
      const vendorId = await vendor(ts, "-d3");
      const c = await request(app)
        .post("/api/v1/contracts")
        .set(H())
        .send({ contractNumber: `D3-${ts}`, vendorId, startDate: "2026-01-01", expiryDate: "2026-12-31" })
        .expect(201);
      const m = await request(app)
        .post("/api/v1/maintenance-records")
        .set(H())
        .send({ vendorId, maintenanceType: "Repair", requestDate: "2026-05-01" })
        .expect(201);
      const upd = await request(app)
        .patch(`/api/v1/maintenance-records/${m.body.data.maintenanceId}`)
        .set(H())
        .send({ contractId: c.body.data.contractId })
        .expect(200);
      expect(String(upd.body.data.contractId)).toBe(String(c.body.data.contractId));
    });

    it("license update re-links vendor and purchase order", async () => {
      const ts = Date.now();
      const v1 = await vendor(ts, "-l1");
      const v2 = await vendor(ts, "-l2");
      const po = await request(app)
        .post("/api/v1/purchase-orders")
        .set(H())
        .send({ orderType: "PO", poNumber: `LIC-${ts}`, vendorId: v2, poDate: "2026-01-01", currency: "USD" })
        .expect(201);
      const lic = await request(app)
        .post("/api/v1/software-licenses")
        .set(H())
        .send({ softwareName: "Office", vendorId: v1, startDate: "2026-01-01", expiryDate: "2027-01-01", licenseQuantity: 5 })
        .expect(201);
      const upd = await request(app)
        .patch(`/api/v1/software-licenses/${lic.body.data.licenseId}`)
        .set(H())
        .send({ vendorId: v2, purchaseOrderId: po.body.data.purchaseOrderId })
        .expect(200);
      expect(String(upd.body.data.vendorId)).toBe(String(v2));
      expect(String(upd.body.data.purchaseOrderId)).toBe(String(po.body.data.purchaseOrderId));
    });
  });
});
