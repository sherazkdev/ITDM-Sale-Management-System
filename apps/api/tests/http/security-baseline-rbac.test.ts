import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { buildApplication } from "../../src/server.js";
import { PermissionKeys } from "../../src/shared/auth/permissions.js";
import { prepareTestDatabase } from "../helpers/prepare-test-database.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";
import { loginAsItStaff, loginAsManager } from "../helpers/role-test-sessions.js";

const IT_STAFF_FORBIDDEN = [
  PermissionKeys.usersManage,
  PermissionKeys.rolesManage,
  PermissionKeys.auditRead,
  PermissionKeys.jobsRun,
  PermissionKeys.financialCorrections,
  PermissionKeys.assetsFinancialsRead,
  PermissionKeys.invoicesRead,
  PermissionKeys.invoicesManage,
  PermissionKeys.budgetsRead,
  PermissionKeys.budgetsManage,
] as const;

const IT_STAFF_OPERATIONAL = [
  PermissionKeys.employeesRead,
  PermissionKeys.employeesWrite,
  PermissionKeys.assetsRead,
  PermissionKeys.assetsManage,
  PermissionKeys.assetsIssue,
  PermissionKeys.assetsReturn,
  PermissionKeys.maintenanceRead,
  PermissionKeys.maintenanceManage,
] as const;

function expectPurchaseCostRedacted(value: Record<string, unknown>): void {
  expect(Object.prototype.hasOwnProperty.call(value, "purchaseCost")).toBe(false);
}

async function permissionsFor(app: Express, cookie: string): Promise<Set<string>> {
  const response = await request(app)
    .get("/api/v1/auth/me")
    .set(sessionRequestHeaders(cookie))
    .expect(200);
  return new Set(response.body.data.permissions as string[]);
}

describe("Security baseline — asset financials and predefined RBAC", () => {
  beforeAll(async () => {
    await prepareTestDatabase();
  }, 120_000);

  it("preserves Admin and Manager financial access while hardening IT Staff", async () => {
    const app = buildApplication().app;
    const adminCookie = await loginAsAdmin(app);
    const managerCookie = await loginAsManager();
    const staffCookie = await loginAsItStaff();

    const adminPermissions = await permissionsFor(app, adminCookie);
    const managerPermissions = await permissionsFor(app, managerCookie);
    const staffPermissions = await permissionsFor(app, staffCookie);

    expect(adminPermissions.has(PermissionKeys.assetsFinancialsRead)).toBe(true);
    expect(managerPermissions.has(PermissionKeys.assetsFinancialsRead)).toBe(true);
    expect(managerPermissions.has(PermissionKeys.assetsManage)).toBe(true);
    for (const permission of IT_STAFF_FORBIDDEN) {
      expect(staffPermissions.has(permission), permission).toBe(false);
    }
    for (const permission of IT_STAFF_OPERATIONAL) {
      expect(staffPermissions.has(permission), permission).toBe(true);
    }
  });

  it("does not let assets.manage read or record purchase cost", async () => {
    const app = buildApplication().app;
    const adminCookie = await loginAsAdmin(app);
    const staffCookie = await loginAsItStaff();
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const category = await request(app)
      .post("/api/v1/asset-categories")
      .set(sessionRequestHeaders(adminCookie))
      .send({ categoryName: `Security category ${stamp}` })
      .expect(201);

    await request(app)
      .post("/api/v1/assets")
      .set(sessionRequestHeaders(staffCookie))
      .send({
        assetCode: `SEC-DENY-${stamp}`,
        assetName: "Denied financial asset",
        categoryId: category.body.data.categoryId,
        purchaseCost: 999,
      })
      .expect(403);

    const created = await request(app)
      .post("/api/v1/assets")
      .set(sessionRequestHeaders(adminCookie))
      .send({
        assetCode: `SEC-ASSET-${stamp}`,
        assetName: "Financially protected asset",
        categoryId: category.body.data.categoryId,
        purchaseCost: 4321.5,
      })
      .expect(201);
    expect(created.body.data.purchaseCost).toBe("4321.5");
    const assetId = created.body.data.assetId as string;

    const detail = await request(app)
      .get(`/api/v1/assets/${assetId}`)
      .set(sessionRequestHeaders(staffCookie))
      .expect(200);
    expectPurchaseCostRedacted(detail.body.data);

    const list = await request(app)
      .get(`/api/v1/assets?search=SEC-ASSET-${stamp}`)
      .set(sessionRequestHeaders(staffCookie))
      .expect(200);
    expect(list.body.data).toHaveLength(1);
    expectPurchaseCostRedacted(list.body.data[0]);

    const updated = await request(app)
      .patch(`/api/v1/assets/${assetId}`)
      .set(sessionRequestHeaders(staffCookie))
      .send({ currentLocation: "Secure store" })
      .expect(200);
    expectPurchaseCostRedacted(updated.body.data);

    const managerCookie = await loginAsManager();
    const managerDetail = await request(app)
      .get(`/api/v1/assets/${assetId}`)
      .set(sessionRequestHeaders(managerCookie))
      .expect(200);
    expect(managerDetail.body.data.purchaseCost).toBe("4321.5");
  });

  it("keeps IT Staff custody operations but redacts nested asset costs", async () => {
    const app = buildApplication().app;
    const adminCookie = await loginAsAdmin(app);
    const managerCookie = await loginAsManager();
    const staffCookie = await loginAsItStaff();
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const category = await request(app)
      .post("/api/v1/asset-categories")
      .set(sessionRequestHeaders(adminCookie))
      .send({ categoryName: `Custody category ${stamp}` })
      .expect(201);
    const employee = await request(app)
      .post("/api/v1/employees")
      .set(sessionRequestHeaders(adminCookie))
      .send({
        employeeNumber: `SEC-EMP-${stamp}`,
        fullName: "Security Custodian",
        department: "IT Operations",
      })
      .expect(201);
    const asset = await request(app)
      .post("/api/v1/assets")
      .set(sessionRequestHeaders(adminCookie))
      .send({
        assetCode: `SEC-CUSTODY-${stamp}`,
        assetName: "Custody asset",
        categoryId: category.body.data.categoryId,
        purchaseCost: 7654.25,
      })
      .expect(201);

    const issued = await request(app)
      .post("/api/v1/asset-issuances")
      .set(sessionRequestHeaders(staffCookie))
      .send({
        employeeId: employee.body.data.employeeId,
        assets: [{ assetId: asset.body.data.assetId }],
      })
      .expect(201);
    expectPurchaseCostRedacted(issued.body.data.lines[0].asset);

    const issuanceId = issued.body.data.documentId as string;
    const staffIssuance = await request(app)
      .get(`/api/v1/asset-issuances/${issuanceId}`)
      .set(sessionRequestHeaders(staffCookie))
      .expect(200);
    expectPurchaseCostRedacted(staffIssuance.body.data.lines[0].asset);

    const managerIssuance = await request(app)
      .get(`/api/v1/asset-issuances/${issuanceId}`)
      .set(sessionRequestHeaders(managerCookie))
      .expect(200);
    expect(managerIssuance.body.data.lines[0].asset.purchaseCost).toBe("7654.25");

    const returned = await request(app)
      .post("/api/v1/asset-returns")
      .set(sessionRequestHeaders(staffCookie))
      .send({
        employeeId: employee.body.data.employeeId,
        assets: [{ assetId: asset.body.data.assetId }],
      })
      .expect(201);
    expectPurchaseCostRedacted(returned.body.data.lines[0].asset);

    const holder = await request(app)
      .get(`/api/v1/assets/${asset.body.data.assetId}/current-holder`)
      .set(sessionRequestHeaders(staffCookie))
      .expect(200);
    expect(holder.body.data.assetStatus).toBe("IN_STOCK");

    const retired = await request(app)
      .post(`/api/v1/assets/${asset.body.data.assetId}/retire`)
      .set(sessionRequestHeaders(staffCookie))
      .expect(200);
    expect(retired.body.data.assetStatus).toBe("RETIRED");
    expectPurchaseCostRedacted(retired.body.data);
  });

  it("denies IT Staff privileged administration and job endpoints", async () => {
    const app = buildApplication().app;
    const staffCookie = await loginAsItStaff();
    const headers = sessionRequestHeaders(staffCookie);

    await request(app).get("/api/v1/users").set(headers).expect(403);
    await request(app).get("/api/v1/roles").set(headers).expect(403);
    await request(app).get("/api/v1/audit-events").set(headers).expect(403);
    await request(app)
      .post("/api/v1/internal/jobs/expiry/run")
      .set(headers)
      .send({ asOf: "2026-11-30T00:00:00.000Z" })
      .expect(403);
  });
});
