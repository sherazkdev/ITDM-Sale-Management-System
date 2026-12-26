import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { PrismaClient } from "@prisma/client";
import { buildApplication } from "../../src/server.js";
import { PermissionKeys } from "../../src/shared/auth/permissions.js";
import { loadEnv } from "../../src/shared/config/env.js";
import { generateSessionToken, hashSessionToken } from "../../src/shared/auth/session-token.js";
import { prepareTestDatabase } from "../helpers/prepare-test-database.js";
import { loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";

const prisma = new PrismaClient();

async function createSessionWithPermissions(
  permissionKeys: string[],
  employeeId?: bigint,
): Promise<string> {
  const permissions = await Promise.all(
    permissionKeys.map((permissionKey) =>
      prisma.permission.upsert({
        where: { permissionKey },
        create: { permissionKey },
        update: {},
      }),
    ),
  );
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const role = await prisma.role.create({
    data: {
      roleKey: `employee_test_${suffix}`,
      displayName: "Employee test role",
      rolePermissions: {
        create: permissions.map((permission) => ({ permissionId: permission.permissionId })),
      },
    },
  });
  const user = await prisma.user.create({
    data: {
      username: `employee.test.${suffix}`,
      displayName: "Employee Test User",
      passwordHash: "not-used-by-session-tests",
      ...(employeeId === undefined ? {} : { employeeId }),
      userRoles: { create: { roleId: role.roleId } },
    },
  });
  const token = generateSessionToken();
  await prisma.session.create({
    data: {
      userId: user.userId,
      tokenHash: hashSessionToken(token),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });
  return `${loadEnv().SESSION_COOKIE_NAME}=${token}`;
}

describe("Employee management security and data integrity", () => {
  beforeAll(async () => {
    await prepareTestDatabase();
  }, 120_000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("keeps personal-data and delete permissions out of predefined manager and IT staff roles", async () => {
    const roles = await prisma.role.findMany({
      where: { roleKey: { in: ["manager", "it_staff"] } },
      include: { rolePermissions: { include: { permission: true } } },
    });
    expect(roles).toHaveLength(2);
    for (const role of roles) {
      const keys = role.rolePermissions.map((entry) => entry.permission.permissionKey);
      expect(keys).not.toContain(PermissionKeys.employeesPersonalRead);
      expect(keys).not.toContain(PermissionKeys.employeesDelete);
      expect(keys).toContain(PermissionKeys.employeesRead);
      expect(keys).toContain(PermissionKeys.employeesWrite);
    }
  });

  it("normalizes CNIC, synchronizes legacy contacts, and redacts protected fields", async () => {
    const app = buildApplication().app;
    const adminCookie = await loginAsAdmin(app);
    const employeeNumber = `EMP-SEC-${Date.now()}`;
    const cnicNumber = String(Date.now()).padStart(13, "0");
    const create = await request(app)
      .post("/api/v1/employees")
      .set(sessionRequestHeaders(adminCookie))
      .send({
        employeeNumber,
        fullName: "Sensitive Test Employee",
        cnicNumber: `${cnicNumber.slice(0, 5)}-${cnicNumber.slice(5, 12)}-${cnicNumber.slice(12)}`,
        officialPhone: "+92 300 1234567",
        officialEmail: "work@example.test",
        personalPhone: "+92 301 7654321",
        personalEmail: "personal@example.test",
        joiningDate: "2021-06-15",
      })
      .expect(201);
    const employeeId = create.body.data.employeeId as string;
    expect(create.body.data.cnicNumber).toBe(cnicNumber);
    expect(create.body.data.officialPhone).toBe(create.body.data.contactNumber);
    expect(create.body.data.officialEmail).toBe(create.body.data.email);

    await request(app)
      .post("/api/v1/employees")
      .set(sessionRequestHeaders(adminCookie))
      .send({
        employeeNumber: `${employeeNumber}-DUP`,
        fullName: "Duplicate CNIC",
        cnicNumber,
      })
      .expect(409);

    const limitedCookie = await createSessionWithPermissions([
      PermissionKeys.employeesRead,
      PermissionKeys.employeesWrite,
      PermissionKeys.reportsRead,
      PermissionKeys.assetsRead,
    ], BigInt(employeeId));
    const category = await request(app)
      .post("/api/v1/asset-categories")
      .set(sessionRequestHeaders(adminCookie))
      .send({ categoryName: `EMP-SEC-CAT-${Date.now()}` })
      .expect(201);
    const asset = await request(app)
      .post("/api/v1/assets")
      .set(sessionRequestHeaders(adminCookie))
      .send({
        assetCode: `EMP-SEC-AST-${Date.now()}`,
        assetName: "Employee redaction test asset",
        categoryId: category.body.data.categoryId,
      })
      .expect(201);
    const issuance = await request(app)
      .post("/api/v1/asset-issuances")
      .set(sessionRequestHeaders(adminCookie))
      .send({
        employeeId,
        receivingDepartment: "IT",
        assets: [{ assetId: asset.body.data.assetId }],
      })
      .expect(201);
    expect(issuance.body.data.employee).not.toHaveProperty("cnicNumber");
    expect(issuance.body.data.employee).not.toHaveProperty("personalPhone");
    expect(issuance.body.data.employee).not.toHaveProperty("personalEmail");

    const movement = await request(app)
      .get(`/api/v1/asset-issuances/${issuance.body.data.documentId}`)
      .set(sessionRequestHeaders(limitedCookie))
      .expect(200);
    expect(movement.body.data.employee).not.toHaveProperty("cnicNumber");
    expect(movement.body.data.employee).not.toHaveProperty("personalEmail");
    const holder = await request(app)
      .get(`/api/v1/assets/${asset.body.data.assetId}/current-holder`)
      .set(sessionRequestHeaders(limitedCookie))
      .expect(200);
    expect(holder.body.data.holder).not.toHaveProperty("personalPhone");
    const profile = await request(app)
      .get("/api/v1/users/me")
      .set(sessionRequestHeaders(limitedCookie))
      .expect(200);
    expect(profile.body.data.employee).not.toHaveProperty("cnicNumber");
    expect(profile.body.data.employee).not.toHaveProperty("personalEmail");
    const detail = await request(app)
      .get(`/api/v1/employees/${employeeId}`)
      .set(sessionRequestHeaders(limitedCookie))
      .expect(200);
    expect(detail.body.data).not.toHaveProperty("cnicNumber");
    expect(detail.body.data).not.toHaveProperty("personalPhone");
    expect(detail.body.data).not.toHaveProperty("personalEmail");
    expect(detail.body.data.officialEmail).toBe("work@example.test");

    const directory = await request(app)
      .get("/api/v1/employees")
      .query({ search: employeeNumber })
      .set(sessionRequestHeaders(limitedCookie))
      .expect(200);
    expect(directory.body.data).toHaveLength(1);
    expect(directory.body.data[0]).not.toHaveProperty("personalEmail");

    await request(app)
      .get("/api/v1/employees")
      .query({ search: cnicNumber, searchBy: "cnicNumber" })
      .set(sessionRequestHeaders(limitedCookie))
      .expect(403);

    await request(app)
      .get("/api/v1/employees/lookup")
      .set(sessionRequestHeaders(limitedCookie))
      .expect(422);
    const lookup = await request(app)
      .get("/api/v1/employees/lookup")
      .query({ search: "Sensitive Test" })
      .set(sessionRequestHeaders(limitedCookie))
      .expect(200);
    const lookupEmployee = lookup.body.data.find(
      (employee: { employeeNumber: string }) => employee.employeeNumber === employeeNumber,
    );
    expect(lookupEmployee).toMatchObject({ employeeNumber, fullName: "Sensitive Test Employee" });
    expect(lookupEmployee).not.toHaveProperty("officialEmail");
    expect(lookupEmployee).not.toHaveProperty("cnicNumber");

    await request(app)
      .patch(`/api/v1/employees/${employeeId}`)
      .set(sessionRequestHeaders(limitedCookie))
      .send({ personalEmail: "changed@example.test" })
      .expect(403);
    const unchanged = await prisma.employee.findUniqueOrThrow({
      where: { employeeId: BigInt(employeeId) },
    });
    expect(unchanged.personalEmail).toBe("personal@example.test");

    const restrictedExport = await request(app)
      .get("/api/v1/reports/employees")
      .query({ format: "json" })
      .set(sessionRequestHeaders(limitedCookie))
      .expect(200);
    expect(restrictedExport.body.data.header).not.toContain("cnicNumber");
    expect(restrictedExport.body.data.header).not.toContain("personalPhone");
    expect(restrictedExport.body.data.header).not.toContain("personalEmail");
    for (const field of ["gender", "dateOfBirth", "address"]) {
      expect(restrictedExport.body.data.header).not.toContain(field);
    }

    const privilegedExport = await request(app)
      .get("/api/v1/reports/employees")
      .query({ format: "json" })
      .set(sessionRequestHeaders(adminCookie))
      .expect(200);
    const { header, rows } = privilegedExport.body.data;
    const row = rows.find((entry: string[]) => entry[0] === employeeNumber);
    expect(row[header.indexOf("cnicNumber")]).toBe(
      `${cnicNumber.slice(0, 5)}-${cnicNumber.slice(5, 12)}-${cnicNumber.slice(12)}`,
    );
  });

  it("imports legacy contact columns through the same contact synchronization path", async () => {
    const app = buildApplication().app;
    const cookie = await loginAsAdmin(app);
    const employeeNumber = `EMP-IMPORT-${Date.now()}`;
    const csv = `employeeNumber,fullName,contactNumber,email\n${employeeNumber},Imported Employee,+92 300 1111111,imported@example.test`;
    const result = await request(app)
      .post("/api/v1/employees/import")
      .set(sessionRequestHeaders(cookie))
      .attach("file", Buffer.from(csv), { filename: "employees.csv", contentType: "text/csv" })
      .expect(200);
    expect(result.body.data.imported).toBe(1);
    const employee = await prisma.employee.findUniqueOrThrow({ where: { employeeNumber } });
    expect(employee.officialPhone).toBe(employee.contactNumber);
    expect(employee.officialEmail).toBe(employee.email);
  });

  it("blocks deletion of employees with linked accounts and allows confirmed removal otherwise", async () => {
    const app = buildApplication().app;
    const adminCookie = await loginAsAdmin(app);
    const suffix = Date.now();
    const linked = await request(app)
      .post("/api/v1/employees")
      .set(sessionRequestHeaders(adminCookie))
      .send({ employeeNumber: `EMP-LINK-${suffix}`, fullName: "Linked Employee" })
      .expect(201);
    const linkedEmployeeId = BigInt(linked.body.data.employeeId as string);
    const linkedUser = await prisma.user.create({
      data: {
        username: `linked.employee.${suffix}`,
        displayName: "Linked employee user",
        passwordHash: "not-used-by-session-tests",
        employeeId: linkedEmployeeId,
      },
    });

    const check = await request(app)
      .get(`/api/v1/employees/${linkedEmployeeId}/deletion-check`)
      .set(sessionRequestHeaders(adminCookie))
      .expect(200);
    expect(check.body.data.references.linkedUserAccounts).toBe(1);
    expect(check.body.data.blockers).toContain("Linked user accounts (1)");

    await request(app)
      .delete(`/api/v1/employees/${linkedEmployeeId}`)
      .set(sessionRequestHeaders(adminCookie))
      .send({ confirm: true })
      .expect(409);
    expect(await prisma.employee.findUnique({ where: { employeeId: linkedEmployeeId } })).not.toBeNull();
    expect(await prisma.user.findUnique({ where: { userId: linkedUser.userId } })).not.toBeNull();

    const limitedCookie = await createSessionWithPermissions([
      PermissionKeys.employeesRead,
      PermissionKeys.employeesWrite,
    ]);
    await request(app)
      .delete(`/api/v1/employees/${linkedEmployeeId}`)
      .set(sessionRequestHeaders(limitedCookie))
      .send({ confirm: true })
      .expect(403);

    const removable = await request(app)
      .post("/api/v1/employees")
      .set(sessionRequestHeaders(adminCookie))
      .send({ employeeNumber: `EMP-DELETE-${suffix}`, fullName: "Removable Employee" })
      .expect(201);
    await request(app)
      .delete(`/api/v1/employees/${removable.body.data.employeeId}`)
      .set(sessionRequestHeaders(adminCookie))
      .send({ confirm: true })
      .expect(200);
    expect(
      await prisma.employee.findUnique({
        where: { employeeId: BigInt(removable.body.data.employeeId as string) },
      }),
    ).toBeNull();
  });
});
