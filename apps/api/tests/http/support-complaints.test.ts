import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import ExcelJS from "exceljs";
import { PrismaClient } from "@prisma/client";
import { buildApplication } from "../../src/server.js";
import { AuthService } from "../../src/modules/auth/auth.service.js";
import { PermissionKeys } from "../../src/shared/auth/permissions.js";
import { prepareTestDatabase } from "../helpers/prepare-test-database.js";
import { cookiePairFromSetCookie, loginAsAdmin, sessionRequestHeaders } from "../helpers/auth-test.js";

const path = "/api/v1/complaints";
const reportPath = "/api/v1/reports/complaints";
const stamp = Date.now();

describe("Support complaints", () => {
  beforeAll(prepareTestDatabase);

  it("validates and persists the complaint lifecycle, history and export data", async () => {
    const app = buildApplication().app;
    const headers = sessionRequestHeaders(await loginAsAdmin(app));
    const prisma = new PrismaClient();
    try {
      const department = await prisma.department.create({
        data: { departmentCode: `SUP-${stamp}`, departmentName: "Support test department" },
      });
      const requester = await prisma.employee.create({
        data: { employeeNumber: `REQ-${stamp}`, fullName: "Support requester", departmentId: department.departmentId,
          officialPhone: "555-0101", contactNumber: "555-0101", personalPhone: "555-0199", address: "Private address" },
      });
      const assignee = await prisma.employee.create({
        data: { employeeNumber: `ASSIGN-${stamp}`, fullName: "Support assignee" },
      });
      const data = {
        complaintNumber: `COMP-${stamp}`, complaintDate: "2026-12-06",
        requesterId: requester.employeeId.toString(), location: "RPF",
        complaintType: "Intermittent network issue", assigneeId: assignee.employeeId.toString(),
        status: "UNDER_PROCESS",
      };
      for (const invalid of [
        { complaintDate: "2026-02-29" }, { location: "UNVERIFIED" }, { status: "OPEN" },
        { requesterId: "999999999" }, { assigneeId: "999999999" }, { departmentId: "999999999" },
        { complaintType: "  " }, { status: "CLOSE" }, { solvedOn: "2026-11-01" },
      ]) {
        await request(app).post(path).set(headers).send({ ...data, ...invalid }).expect(422);
      }
      const createAttempts = await Promise.all([1, 2].map(() => request(app).post(path).set(headers).send(data)));
      expect(createAttempts.map((result) => result.status).sort()).toEqual([201, 409]);
      const row = createAttempts.find((result) => result.status === 201)?.body.data;
      expect(row).toMatchObject({
        complaintNumber: data.complaintNumber, complaintDate: "2026-12-06T00:00:00.000Z", location: "RPF",
        complaintType: data.complaintType, status: "UNDER_PROCESS", solvedOn: null,
        requester: { fullName: requester.fullName, officialPhone: "555-0101" },
        assignee: { fullName: assignee.fullName },
        department: { departmentId: department.departmentId.toString(), departmentName: department.departmentName },
      });
      expect(row.requester).not.toHaveProperty("personalPhone");
      expect(row.requester).not.toHaveProperty("address");

      const url = `${path}/${row.complaintId}`;
      const progress = `${url}/progress`;
      await request(app).post(progress).set(headers).send({ progressDate: "2026-12-05", details: "Too early" }).expect(422);
      for (const [progressDate, details] of [["2026-12-08", "Tested connection"], ["2026-12-07", "Received request"]]) {
        await request(app).post(progress).set(headers).send({ progressDate, details }).expect(201);
      }
      await request(app).patch(url).set(headers).send({ complaintDate: "2026-12-08" }).expect(422);
      await request(app).patch(url).set(headers).send({ status: "CLOSE", solvedOn: "2026-12-05" }).expect(422);

      await prisma.employee.update({ where: { employeeId: requester.employeeId }, data: { isActive: false } });
      await prisma.employee.update({ where: { employeeId: assignee.employeeId }, data: { isActive: false } });
      await prisma.department.update({ where: { departmentId: department.departmentId }, data: { isActive: false } });
      await request(app).post(path).set(headers).send({ ...data, complaintNumber: "INACTIVE-CHECK" }).expect(422);
      await request(app).patch(url).set(headers).send({
        requesterId: data.requesterId, assigneeId: data.assigneeId, complaintType: "Switch port fault",
        status: "CLOSE", solvedOn: "2026-12-09", solutionDetail: "Replaced the port.",
      }).expect(200);
      await request(app).patch(url).set(headers).send({ location: "PORTABLE_WELL" }).expect(200);
      await request(app).post(progress).set(headers).send({ progressDate: "2026-12-10", details: "After close" }).expect(409);
      const detail = (await request(app).get(url).set(headers).expect(200)).body.data;
      expect(detail).toMatchObject({
        requester: { employeeId: data.requesterId }, assignee: { employeeId: data.assigneeId },
        department: { departmentId: department.departmentId.toString() }, status: "CLOSE",
        solvedOn: "2026-12-09T00:00:00.000Z", solutionDetail: "Replaced the port.", location: "PORTABLE_WELL",
        progress: [{ details: "Received request" }, { details: "Tested connection" }],
      });
      const list = await request(app).get(path).query({ search: data.complaintNumber }).set(headers).expect(200);
      expect(list.body.meta.total).toBe(1);
      expect(list.body.data[0].complaintId).toBe(row.complaintId);

      const exportQuery = { search: data.complaintNumber };
      const report = await request(app).get(reportPath).query(exportQuery).set(headers).expect(200);
      const expected = [
        data.complaintNumber, "2026-12-06", `${requester.fullName} (${requester.employeeNumber})`, "555-0101",
        "Portable Well", department.departmentName, "Switch port fault", `${assignee.fullName} (${assignee.employeeNumber})`,
        "Close", "2026-12-09", "Replaced the port.", "2026-12-07: Received request\n2026-12-08: Tested connection",
      ];
      expect(report.body.data.rows).toEqual([expected]);
      const csv = await request(app).get(reportPath).query({ ...exportQuery, format: "csv" }).set(headers).expect(200);
      expect(csv.text).toContain(expected.at(-1));
      expect(csv.text).not.toMatch(/555-0199|Private address/);
      for (const format of ["xlsx", "pdf"]) {
        const binary = await request(app).get(reportPath).query({ ...exportQuery, format }).set(headers).buffer(true)
          .parse((res, done) => {
            const chunks: Buffer[] = [];
            res.on("data", (chunk: Buffer) => chunks.push(chunk));
            res.on("end", () => done(null, Buffer.concat(chunks)));
          }).expect(200);
        if (format === "pdf") {
          expect(binary.body.subarray(0, 5).toString()).toBe("%PDF-");
        } else {
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(binary.body);
          const rows = workbook.worksheets[0]?.getRows(1, 10) ?? [];
          expect(rows.some((record) => expected.every((cell) => record.values instanceof Array && record.values.includes(cell)))).toBe(true);
        }
      }
      const audits = await prisma.auditLog.findMany({
        where: { targetId: row.complaintId, targetType: "support_complaint", result: "success" },
      });
      expect(audits.map((event) => event.action).sort()).toEqual([
        "complaint.create", "complaint.progress.add", "complaint.progress.add", "complaint.update", "complaint.update",
      ]);
      await expect(prisma.employee.delete({ where: { employeeId: requester.employeeId } })).rejects.toMatchObject({ code: "P2003" });
    } finally {
      await prisma.$disconnect();
    }
  });

  it("enforces complaint read/write boundaries and excludes contacts for read-only users", async () => {
    const app = buildApplication().app;
    await request(app).get(path).expect(401);
    const prisma = new PrismaClient();
    try {
      const password = `Support_Test_${stamp}!`;
      const passwordHash = await AuthService.hashPasswordForStorage(password);
      const login = async (name: string, keys: string[]) => {
        const permissions = await prisma.permission.findMany({ where: { permissionKey: { in: keys } } });
        const username = `support-${name}-${stamp}`;
        await prisma.user.create({
          data: { username, displayName: name, passwordHash, userRoles: { create: { role: { create: {
            roleKey: username, displayName: name,
            rolePermissions: { create: permissions.map(({ permissionId }) => ({ permissionId })) },
          } } } } },
        });
        const response = await request(app).post("/api/v1/auth/login").send({ username, password }).expect(200);
        return sessionRequestHeaders(cookiePairFromSetCookie(response.headers["set-cookie"]));
      };
      const adminHeaders = sessionRequestHeaders(await loginAsAdmin(app));
      const employee = await prisma.employee.create({
        data: { employeeNumber: `RBAC-${stamp}`, fullName: "Support permission check", officialPhone: "555-0143", contactNumber: "555-0143" },
      });
      const input = {
        complaintNumber: `PRIVATE-${stamp}`, complaintDate: "2026-12-10", requesterId: employee.employeeId.toString(),
        location: "ISLAMABAD", complaintType: "Permission check", assigneeId: employee.employeeId.toString(), status: "UNDER_PROCESS",
      };
      const created = (await request(app).post(path).set(adminHeaders).send(input).expect(201)).body.data;
      const url = `${path}/${created.complaintId}`;
      const reportOnly = await login("report-only", [PermissionKeys.reportsRead]);
      await request(app).get(path).set(reportOnly).expect(403);
      await request(app).get(url).set(reportOnly).expect(403);
      await request(app).get(reportPath).set(reportOnly).expect(403);

      const reader = await login("reader", [PermissionKeys.maintenanceRead, PermissionKeys.reportsRead]);
      const detail = (await request(app).get(url).set(reader).expect(200)).body.data;
      expect(detail.requester).not.toHaveProperty("officialPhone");
      expect(detail.requester).not.toHaveProperty("contactNumber");
      const result = await request(app).get(reportPath).query({ search: input.complaintNumber }).set(reader).expect(200);
      expect(result.body.data.header).not.toContain("Contact Number");
      expect(result.text).not.toContain("555-0143");
      const csv = await request(app).get(reportPath).query({ search: input.complaintNumber, format: "csv" }).set(reader).expect(200);
      expect(csv.text).not.toMatch(/Contact Number|555-0143/);
      await request(app).post(path).set(reader).send(input).expect(403);
      await request(app).patch(url).set(reader).send({ status: "CLOSE" }).expect(403);
      await request(app).post(`${url}/progress`).set(reader).send({ progressDate: "2026-12-10", details: "Forbidden" }).expect(403);
    } finally {
      await prisma.$disconnect();
    }
  });
});
