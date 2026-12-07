import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { PrismaClient } from "@prisma/client";
import { pino } from "pino";
import { buildApplication } from "../../src/server.js";
import { prepareTestDatabase } from "../helpers/prepare-test-database.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";
import { NotificationService } from "../../src/modules/notifications/notification.service.js";
import { loadEnv } from "../../src/shared/config/env.js";
import { runScheduledJobsOnce } from "../../src/shared/jobs/scheduled-jobs.js";
import { daysUntilExpiryDateOnly, resolveDueExpiryMilestone } from "../../src/shared/domain/expiry-reminder-policy.js";

const prisma = new PrismaClient();
afterAll(() => prisma.$disconnect());

describe("Offline notification catch-up (1 to 90+ days offline)", () => {
  beforeAll(async () => {
    await prepareTestDatabase();
  }, 120_000);

  it("resolveDueExpiryMilestone resolves exact, missed, and 31/60/90-day overdue milestones without dropping", () => {
    expect(resolveDueExpiryMilestone(61)).toBeNull();
    expect(resolveDueExpiryMilestone(60)).toBe(60);
    expect(resolveDueExpiryMilestone(59)).toBe(60);
    expect(resolveDueExpiryMilestone(6)).toBe(7);
    expect(resolveDueExpiryMilestone(0)).toBe(0);
    expect(resolveDueExpiryMilestone(-1)).toBe(0);
    expect(resolveDueExpiryMilestone(-7)).toBe(0);
    expect(resolveDueExpiryMilestone(-30)).toBe(0);
    expect(resolveDueExpiryMilestone(-31)).toBe(0);
    expect(resolveDueExpiryMilestone(-60)).toBe(0);
    expect(resolveDueExpiryMilestone(-90)).toBe(0);
  });

  it("recovers missed reminders after 1, 7, 30, 31, 60, and 90 days offline without duplicates", async () => {
    const app = buildApplication().app;
    const cookie = await loginAsAdmin(app);
    const ts = Date.now();

    const vendor = await request(app)
      .post("/api/v1/vendors")
      .set(sessionRequestHeaders(cookie))
      .send({ vendorName: `CatchupLongV-${ts}` })
      .expect(201);
    const vendorId = vendor.body.data.vendorId as string;

    const restartAt = new Date("2026-11-15T09:00:00.000Z");
    const offlineDaysCases = [1, 7, 30, 31, 60, 90] as const;
    const contractIds: Array<{ daysOffline: number; contractId: string }> = [];

    for (const daysOffline of offlineDaysCases) {
      const expiry = new Date(restartAt);
      expiry.setUTCDate(expiry.getUTCDate() - daysOffline);
      const expiryIso = expiry.toISOString().slice(0, 10);
      const c = await request(app)
        .post("/api/v1/contracts")
        .set(sessionRequestHeaders(cookie))
        .send({
          contractNumber: `C-OFF-${daysOffline}-${ts}`,
          vendorId,
          startDate: "2026-01-01",
          expiryDate: expiryIso,
        })
        .expect(201);
      contractIds.push({ daysOffline, contractId: String(c.body.data.contractId) });
    }

    // Also test a pre-expiry missed milestone (offline on day 7, restart on day 6)
    const preExpiry = new Date(restartAt);
    preExpiry.setUTCDate(preExpiry.getUTCDate() + 6);
    const preContract = await request(app)
      .post("/api/v1/contracts")
      .set(sessionRequestHeaders(cookie))
      .send({
        contractNumber: `C-PRE-D7-${ts}`,
        vendorId,
        startDate: "2026-01-01",
        expiryDate: preExpiry.toISOString().slice(0, 10),
      })
      .expect(201);

    // Pre-deliver a PO milestone before outage to ensure no duplicate after restart
    const prePoExpiry = new Date(restartAt);
    prePoExpiry.setUTCDate(prePoExpiry.getUTCDate() + 6);
    const prePoExpiryIso = prePoExpiry.toISOString().slice(0, 10);
    const po = await request(app)
      .post("/api/v1/purchase-orders")
      .set(sessionRequestHeaders(cookie))
      .send({
        orderType: "PO",
        poNumber: `PO-PRE-${ts}`,
        vendorId,
        poDate: "2026-01-01",
        currency: "USD",
        validUntil: prePoExpiryIso,
      })
      .expect(201);

    const adminUsers = await prisma.user.findMany({
      where: { isActive: true, userRoles: { some: { role: { roleKey: "admin" } } } },
      select: { userId: true },
    });
    for (const u of adminUsers) {
      await prisma.notificationEvent.create({
        data: {
          eventType: "PO_VALID_UNTIL",
          entityType: "purchase_order",
          entityId: String(po.body.data.purchaseOrderId),
          dueOn: new Date(`${prePoExpiryIso}T00:00:00.000Z`),
          dedupeKey: `PO_VALID_UNTIL:${po.body.data.purchaseOrderId}:${prePoExpiryIso}:d7:u${u.userId}`,
          recipientUserId: u.userId,
          payload: { poNumber: `PO-PRE-${ts}`, daysUntil: 7 },
        },
      });
    }

    const svc = new NotificationService(prisma, loadEnv());
    const logger = pino({ level: "silent" });
    const jobs = [{ name: "expiry", run: (asOf: Date) => svc.runExpiryScan(asOf) }];

    // Concurrent startup runs
    const [runA, runB] = await Promise.all([
      runScheduledJobsOnce(prisma, jobs, logger, restartAt),
      runScheduledJobsOnce(prisma, jobs, logger, restartAt),
    ]);
    expect(runA.ran || runB.ran).toBe(true);

    // Every 1, 7, 30, 31, 60, 90-day offline contract must be recovered exactly once per admin
    for (const { daysOffline, contractId } of contractIds) {
      const notes = await prisma.notificationEvent.findMany({
        where: { eventType: "CONTRACT_EXPIRY", entityId: contractId },
      });
      expect(notes).toHaveLength(adminUsers.length);
      const payload = notes[0]?.payload as Record<string, unknown>;
      expect(payload.caughtUpMilestone).toBe(0);
      expect(payload.daysUntil).toBe(-daysOffline);
    }

    // Missed d7 recovered on day 6
    const preNotes = await prisma.notificationEvent.findMany({
      where: { eventType: "CONTRACT_EXPIRY", entityId: String(preContract.body.data.contractId) },
    });
    expect(preNotes).toHaveLength(adminUsers.length);
    expect((preNotes[0]?.payload as Record<string, unknown>).caughtUpMilestone).toBe(7);

    // Pre-notified PO d7 not duplicated
    const poNotes = await prisma.notificationEvent.findMany({
      where: { eventType: "PO_VALID_UNTIL", entityId: String(po.body.data.purchaseOrderId) },
    });
    expect(poNotes).toHaveLength(adminUsers.length);

    // Repeated restarts produce zero new duplicates
    const repeat1 = await runScheduledJobsOnce(prisma, jobs, logger, restartAt);
    const repeat2 = await runScheduledJobsOnce(prisma, jobs, logger, restartAt);
    expect((repeat1.results.expiry as { created: number }).created).toBe(0);
    expect((repeat2.results.expiry as { created: number }).created).toBe(0);
  });
});


describe("Bounded expiry scans against PostgreSQL", () => {
  it("uses deterministic UTC date boundaries for offset-equivalent instants", () => {
    const expiry = new Date("2026-11-16T00:00:00Z");
    expect(daysUntilExpiryDateOnly(new Date("2026-11-15T23:59:59Z"), expiry)).toBe(1);
    expect(daysUntilExpiryDateOnly(new Date("2026-11-16T04:59:59+05:00"), expiry)).toBe(1);
    expect(daysUntilExpiryDateOnly(new Date("2026-11-16T00:00:00Z"), expiry)).toBe(0);
  });

  it("processes 401 records per entity, bounds writes, preserves unread history and catches concurrent inserts next pass", async () => {
    const prefix = `BATCH-${Date.now()}`;
    const vendor = await prisma.vendor.create({ data: { vendorName: prefix } });
    const startDate = new Date("2026-01-01Z");
    const expiryDate = new Date("2026-08-17Z");
    await prisma.contract.createMany({ data: Array.from({length:401}, (_,i) => ({contractNumber:`${prefix}-${i}`, vendorId:vendor.vendorId,startDate,expiryDate})) });
    await prisma.softwareLicense.createMany({ data: Array.from({length:401}, (_,i) => ({softwareName:`${prefix}-${i}`,startDate,expiryDate,licenseQuantity:1,status:"active"})) });
    await prisma.purchaseOrder.createMany({ data: Array.from({length:401}, (_,i) => ({poNumber:`${prefix}-${i}`,vendorId:vendor.vendorId,poDate:startDate,validUntil:expiryDate,currency:"USD",totalAmount:100,status:"DRAFT",orderType:i%2?"PO":"LVO"})) });
    const old = await prisma.notificationEvent.create({data:{eventType:"TEST_HISTORY",entityType:"test",entityId:prefix,dueOn:startDate,dedupeKey:prefix,payload:{preserve:true}}});
    let inserted: bigint | undefined;
    let intercept = true;
    const writeSizes: number[] = [];
    const observed = prisma.$extends({query:{
      contract:{async findMany({args,query}) {
        const rows = await query(args);
        if (intercept && !inserted && rows.length === 200) {
          inserted = (await prisma.contract.create({data:{contractNumber:`${prefix}-late`,vendorId:vendor.vendorId,startDate,expiryDate}})).contractId;
          await prisma.contract.update({where:{contractId:rows[199]!.contractId},data:{expiryDate:new Date("2030-01-01Z")}});
        }
        return rows;
      }},
      notificationEvent:{async createMany({args,query}) {
        writeSizes.push(Array.isArray(args.data)?args.data.length:1);
        expect(args.skipDuplicates).toBe(true);
        return query(args);
      }}
    }});
    const svc = new NotificationService(observed as unknown as PrismaClient, loadEnv());
    const asOf = new Date("2026-11-15T09:00:00Z");
    {
      await svc.runExpiryScan(asOf);
      expect(inserted).toBeDefined();
      expect(await prisma.notificationEvent.count({where:{eventType:"CONTRACT_EXPIRY",entityId:String(inserted)}})).toBe(0);
      expect(writeSizes.length).toBeGreaterThan(6);
      expect(writeSizes.every(size => size <= 200)).toBe(true);
      for (const [type, key] of [["CONTRACT_EXPIRY","contractNumber"],["LICENSE_EXPIRY","softwareName"],["PO_VALID_UNTIL","poNumber"]]) {
        const notes = await prisma.notificationEvent.findMany({where:{eventType:type,payload:{path:[key!],string_starts_with:prefix}}});
        expect(new Set(notes.map(n=>n.entityId)).size).toBe(401);
        expect(notes.every(n=>(n.payload as Record<string,unknown>).caughtUpMilestone===0)).toBe(true);
      }
      intercept = false;
      await Promise.all([svc.runExpiryScan(asOf),svc.runExpiryScan(asOf)]);
      const recipients = await prisma.user.count({where:{isActive:true,isLocked:false,userRoles:{some:{role:{roleKey:"admin",isActive:true}}}}});
      expect(await prisma.notificationEvent.count({where:{eventType:"CONTRACT_EXPIRY",entityId:String(inserted)}})).toBe(recipients);
      expect((await svc.runExpiryScan(asOf)).created).toBe(0);
      expect(await prisma.notificationEvent.findUnique({where:{notificationEventId:old.notificationEventId}})).toEqual(old);
      const unique = await prisma.$queryRaw<Array<{indexdef:string}>>`SELECT indexdef FROM pg_indexes WHERE tablename='notification_events' AND indexname='notification_events_dedupe_key_key'`;
      expect(unique[0]?.indexdef).toContain("UNIQUE");
    }
  });

  it("propagates database write failures and scheduler records an error", async () => {
    const failing = prisma.$extends({query:{notificationEvent:{async createMany() { throw new Error("injected database outage"); }}}});
    const svc = new NotificationService(failing as unknown as PrismaClient, loadEnv());
    {
      await expect(svc.runExpiryScan(new Date("2026-11-15Z"))).rejects.toThrow("injected database outage");
      const result = await runScheduledJobsOnce(prisma,[{name:"expiry",run:d=>svc.runExpiryScan(d)}],pino({level:"silent"}),new Date("2026-11-15Z"));
      expect(result.results.expiry).toEqual({error:true});
    }
  });
});
