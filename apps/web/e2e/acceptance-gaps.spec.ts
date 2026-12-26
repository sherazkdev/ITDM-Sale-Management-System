import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
import ExcelJS from "exceljs";

const db = new PrismaClient();
const stamp = `${Date.now()}`;
const username = `gap-reader-${stamp}`;
const password = "AcceptanceFixtureOnly!12";
const headers = { "x-itdms-requested-with": "itdms" };

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.hostname !== "127.0.0.1" || url.port !== "55448" || url.pathname !== "/itdms_e2e_utf8") throw new Error("Requires the recovered, verified acceptance database");
  const rows = await db.$queryRaw<{data_directory: string}[]>`SHOW data_directory`;
  expect(rows[0]?.data_directory.replaceAll("\\", "/")).toBe("D:/ITDM-Sale-Management-safe-integration/.reference/acceptance-20261204-pg");
  const permission = await db.permission.findUniqueOrThrow({where: {permissionKey: "employees.read"}});
  const role = await db.role.create({data: {roleKey: username, displayName: username, rolePermissions: {create: {permissionId: permission.permissionId}}}});
  await db.user.create({data: {username, displayName: "Acceptance reader", passwordHash: await hash(password, 12), userRoles: {create: {roleId: role.roleId}}}});
});
test.afterAll(async () => { await db.$disconnect(); });

test("HTTP admin audit records actor request and persisted mutations without secrets", async ({page,browser}) => {
  const fixtureName = `gap-http-audit-${stamp}`;
  const admin = await db.user.findUniqueOrThrow({where:{username:"admin.dev"}});
  const created = await page.request.post("/api/v1/users",{headers,data:{username:fixtureName,displayName:"HTTP audit fixture",password,roleKeys:[username]}});
  expect(created.status(),await created.text()).toBe(201);
  const envelope = await created.json(); const id = String(envelope.data.userId);
  expect(envelope.data.passwordHash).toBeUndefined();
  const context = await browser.newContext({baseURL:process.env.WEB_ORIGIN,storageState:{cookies:[],origins:[]}});
  const assertAudit = async (action:string,requestId:string) => {
    const rows = await db.auditLog.findMany({where:{targetType:"user",targetId:id,action,requestId}});
    expect(rows).toHaveLength(1); expect(rows[0]!.actorUserId).toBe(admin.userId);
    expect(rows[0]!.result).toBe("success");
    expect(JSON.stringify(rows[0]!.metadata)).not.toContain(password);
    expect(JSON.stringify(rows[0]!.metadata)).not.toContain("passwordHash");
  };
  try {
    await assertAudit("user.create",envelope.meta.requestId);
    expect((await context.request.post("/api/v1/auth/login",{headers,data:{username:fixtureName,password}})).status()).toBe(200);
    const updated = await page.request.patch(`/api/v1/users/${id}`,{headers,data:{displayName:"HTTP audit edited",isActive:false}});
    expect(updated.status()).toBe(200); await assertAudit("user.update",(await updated.json()).meta.requestId);
    expect((await context.request.get("/api/v1/employees")).status()).toBe(401);
    expect(await db.session.count({where:{userId:BigInt(id),revokedAt:null}})).toBe(0);
    const roles = await page.request.put(`/api/v1/users/${id}/roles`,{headers,data:{roleKeys:[]}});
    expect(roles.status()).toBe(200); await assertAudit("user.roles.update",(await roles.json()).meta.requestId);
    const saved = await db.user.findUniqueOrThrow({where:{userId:BigInt(id)}});
    expect(saved.displayName).toBe("HTTP audit edited"); expect(saved.isActive).toBe(false);
    expect(saved.email).toBeNull(); expect(await db.userRole.count({where:{userId:BigInt(id)}})).toBe(0);
    const before = await db.auditLog.count({where:{targetType:"user",targetId:id,result:"success"}});
    const duplicate = await page.request.post("/api/v1/users",{headers,data:{username:fixtureName,displayName:"Duplicate",password,roleKeys:[username]}});
    expect(duplicate.status()).toBe(409);
    expect(await db.user.count({where:{username:fixtureName}})).toBe(1);
    expect(await db.auditLog.count({where:{targetType:"user",targetId:id,result:"success"}})).toBe(before);
  } finally {await context.close();}
});

test("contract browser edit persists and invalid dates and duplicates preserve the record", async ({page}) => {
  const number = `GAP-CONTRACT-${stamp}`;
  const vendor = await page.request.post("/api/v1/vendors", {headers,data:{vendorName:number}});
  expect(vendor.status()).toBe(201);
  const data = {contractNumber:number,vendorId:(await vendor.json()).data.vendorId,startDate:"2026-01-01",expiryDate:"2027-12-31",currency:"PKR",contractValue:200000};
  const created = await page.request.post("/api/v1/contracts",{headers,data});
  expect(created.status()).toBe(201); const id = (await created.json()).data.contractId;
  expect((await page.request.post("/api/v1/contracts",{headers,data})).status()).toBe(409);
  expect((await page.request.patch(`/api/v1/contracts/${id}`,{headers,data:{expiryDate:"2025-01-01"}})).status()).toBe(422);
  await page.goto(`/contracts/${id}`);
  await page.getByRole("button",{name:"Edit",exact:true}).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("#edit-start")).toHaveValue("2026-01-01");
  await expect(dialog.locator("#edit-expiry")).toHaveValue("2027-12-31");
  await dialog.locator("#edit-value").fill("210000.50");
  await dialog.locator("#edit-renewal").fill("Acceptance reviewed");
  await dialog.getByRole("button",{name:"Save changes",exact:true}).click();
  await expect(dialog).toBeHidden(); await page.reload();
  await expect(page.getByText("Acceptance reviewed",{exact:true})).toBeVisible();
  const row = await db.contract.findUniqueOrThrow({where:{contractId:BigInt(id)}});
  expect(row.contractValue?.toString()).toBe("210000.5");
  expect(row.expiryDate.toISOString().slice(0,10)).toBe("2027-12-31");
  await page.goto(`/search?q=${number}`);
  await page.getByLabel("Search scope",{exact:true}).selectOption("contract");
  const resultLink = page.getByRole("link",{name:`${number} Acceptance reviewed`,exact:true});
  await expect(resultLink).toBeVisible();
  await expect(resultLink).toHaveAttribute("href",`/contracts/${id}`);
});

test("role removal revokes the active session and prevents self escalation", async ({page,browser}) => {
  const context = await browser.newContext({baseURL:process.env.WEB_ORIGIN,storageState:{cookies:[],origins:[]}});
  try {
    const user = await db.user.findUniqueOrThrow({where:{username}});
    expect((await context.request.post("/api/v1/auth/login",{headers,data:{username,password}})).status()).toBe(200);
    expect((await context.request.put(`/api/v1/users/${user.userId}/roles`,{headers,data:{roleKeys:["admin"]}})).status()).toBe(403);
    expect((await page.request.put(`/api/v1/users/${user.userId}/roles`,{headers,data:{roleKeys:[]}})).status()).toBe(200);
    expect((await context.request.get("/api/v1/employees")).status()).toBe(401);
    expect(await db.session.count({where:{userId:user.userId,revokedAt:null}})).toBe(0);
    expect((await context.request.post("/api/v1/auth/login",{headers,data:{username,password}})).status()).toBe(200);
    expect((await context.request.get("/api/v1/employees")).status()).toBe(403);
    // Restore only this fixture's permission for other tests in the same file.
    expect((await page.request.put(`/api/v1/users/${user.userId}/roles`,{headers,data:{roleKeys:[username]}})).status()).toBe(200);
  } finally { await context.close(); }
});

const sensitive = ["/users", "/roles", "/audit-events", "/invoices", "/budget-allocations", "/documents/1/metadata", "/reports/inventory", "/reports/invoices", "/reports/document-metadata", "/reports/audit-logs", "/purchase-orders", "/low-value-orders", "/maintenance-records", "/maintenance-schedules", "/software-licenses", "/assets", "/non-asset-stock-items", "/notifications", "/vendors", "/contracts", "/departments", "/search?search=USB"];
for (const route of sensitive) {
  test(`anonymous cannot read ${route}`, async ({browser}) => {
    const context = await browser.newContext({baseURL: process.env.WEB_ORIGIN, storageState: {cookies: [], origins: []}});
    try { expect((await context.request.get(`/api/v1${route}`)).status()).toBe(401); }
    finally { await context.close(); }
  });
}

test("employee reader cannot cross sensitive module or write boundaries", async ({browser}) => {
  const context = await browser.newContext({baseURL: process.env.WEB_ORIGIN, storageState: {cookies: [], origins: []}});
  try {
    expect((await context.request.post("/api/v1/auth/login", {headers, data: {username, password}})).status()).toBe(200);
    expect((await context.request.get("/api/v1/employees")).status()).toBe(200);
    for (const route of sensitive) expect((await context.request.get(`/api/v1${route}`)).status(), route).toBe(403);
    const employeeNumber = `DENIED-${stamp}`;
    expect((await context.request.post("/api/v1/employees", {headers, data: {employeeNumber, fullName: "Must not persist"}})).status()).toBe(403);
    expect(await db.employee.count({where: {employeeNumber}})).toBe(0);
    for (const route of ["/vendors", "/contracts", "/purchase-orders", "/low-value-orders", "/invoices", "/assets", "/non-asset-stock-items", "/departments", "/maintenance-records", "/maintenance-schedules", "/software-licenses", "/users", "/roles", "/financial-years", "/budget-allocations", "/asset-issuances", "/asset-returns"]) {
      expect((await context.request.post(`/api/v1${route}`, {headers, data: {}})).status(), route).toBe(403);
    }
  } finally { await context.close(); }
});

test("department browser create, validation, duplicate, edit, deactivate, refresh and persisted search", async ({page}) => {
  const code = `GAP-${stamp}`;
  const name = `Acceptance department ${stamp}`;
  await page.goto("/departments");
  await page.getByRole("button", { name: "actions", exact: true }).click();
  await page.getByRole("menuitem", { name: /^add new department/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", {name: "Create", exact: true}).click();
  await expect(dialog).toBeVisible();
  expect(await db.department.count({where: {departmentCode: code}})).toBe(0);
  await dialog.locator("#dept-name").fill(name);
  await dialog.locator("#dept-code").fill(code);
  const created = page.waitForResponse(r => r.url().endsWith("/api/v1/departments") && r.request().method() === "POST");
  await dialog.getByRole("button", {name: "Create", exact: true}).click();
  expect((await created).status()).toBe(201);
  await expect(dialog).toBeHidden();
  const saved = await db.department.findUniqueOrThrow({where: {departmentCode: code}});
  expect(saved.departmentName).toBe(name);
  const duplicate = await page.request.post("/api/v1/departments", {headers, data: {departmentName: name, departmentCode: code}});
  expect(duplicate.status()).toBe(409);
  await page.goto(`/departments?search=${encodeURIComponent(code)}`);
  await page.getByRole("row").filter({hasText: code}).click();
  await dialog.locator("#dept-name").fill(`${name} edited`);
  await dialog.getByRole("switch").uncheck();
  const updated = page.waitForResponse(r => r.url().endsWith(`/api/v1/departments/${saved.departmentId}`) && r.request().method() === "PATCH");
  await dialog.getByRole("button", {name: "Save changes", exact: true}).click();
  expect((await updated).status()).toBe(200);
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole("row").filter({hasText: code})).toContainText(`${name} edited`);
  const persisted = await db.department.findUniqueOrThrow({where: {departmentCode: code}});
  expect(persisted.departmentName).toBe(`${name} edited`);
  expect(persisted.isActive).toBe(false);
  expect(await db.department.count({where: {departmentCode: code}})).toBe(1);
});

test("schedule browser create, complete, pause, resume and end preserves history", async ({page}) => {
  const title = `Gap schedule ${stamp}`;
  const vendor = await page.request.post("/api/v1/vendors", {headers, data: {vendorName: title}});
  expect(vendor.status()).toBe(201);
  const po = await page.request.post("/api/v1/purchase-orders", {headers, data: {orderType: "PO", poNumber: `GAP-SCHED-${stamp}`, vendorId: (await vendor.json()).data.vendorId, poDate: "2026-12-05", currency: "USD"}});
  expect(po.status()).toBe(201);
  await page.goto(`/maintenance/schedules/new?purchaseOrderId=${(await po.json()).data.purchaseOrderId}`);
  await page.getByRole("button", {name: "Create schedule", exact: true}).click();
  expect(await db.maintenanceSchedule.count({where: {title}})).toBe(0);
  await page.locator("#title").fill(title);
  await page.locator("#anchorDate").fill("2026-12-05");
  await page.locator("#leadDays").fill("60");
  await page.getByRole("button", {name: "Create schedule", exact: true}).click();
  await expect(page).toHaveURL(/\/maintenance\/schedules\/\d+$/);
  const saved = await db.maintenanceSchedule.findFirstOrThrow({where: {title}});
  expect(saved.reminderLeadDays).toBe(60);
  await page.reload();
  await page.getByRole("button", {name: "Complete current period", exact: true}).click();
  await page.locator("#complete-date").fill("2026-12-05");
  await page.locator("#complete-cost").fill("25.50");
  await page.getByRole("dialog").getByRole("button", {name: "Complete period", exact: true}).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  const completed = await db.maintenanceSchedule.findUniqueOrThrow({where: {scheduleId: saved.scheduleId}, include: {records: true}});
  expect(completed.completedPeriods).toBe(1); expect(completed.records).toHaveLength(1);
  expect(completed.nextDueDate.toISOString().slice(0,10)).toBe("2027-03-05");
  for (const [button,status,next] of [["Pause","PAUSED","Resume"],["Resume","ACTIVE","Pause"]]) {
    await page.getByRole("button", {name: button, exact: true}).click();
    await expect(page.getByRole("button", {name: next, exact: true})).toBeVisible();
    expect((await db.maintenanceSchedule.findUniqueOrThrow({where: {scheduleId: saved.scheduleId}})).status).toBe(status);
  }
  await page.getByRole("button", {name: "End schedule", exact: true}).click();
  await page.getByRole("dialog").getByRole("button", {name: "End schedule", exact: true}).click();
  await expect.poll(async () => (await db.maintenanceSchedule.findUniqueOrThrow({where: {scheduleId: saved.scheduleId}})).status).toBe("ENDED");
  await page.reload();
  await expect(page.getByRole("button", {name: "Resume", exact: true})).toHaveCount(0);
  expect((await page.request.patch(`/api/v1/maintenance-schedules/${saved.scheduleId}`, {headers, data: {status: "ACTIVE"}})).status()).toBe(409);
});

test("license browser create and edit persists; invalid dates rejected and renewal remains blocked", async ({page}) => {
  const name = `Gap license ${stamp}`;
  await page.goto("/software-licenses/new");
  await page.locator("#softwareName").fill(name);
  await page.locator("#startDate").fill("2026-01-01");
  await page.locator("#expiryDate").fill("2027-01-01");
  await page.locator("#licenseQuantity").fill("2");
  await page.getByRole("button", {name: "Create license", exact: true}).click();
  await expect(page).toHaveURL(/\/software-licenses\/\d+$/);
  const saved = await db.softwareLicense.findFirstOrThrow({where: {softwareName: name}});
  expect(saved.licenseQuantity).toBe(2);
  await page.getByRole("button", {name: "Edit", exact: true}).click();
  await page.getByRole("dialog").locator('input[name="softwareName"]').fill(`${name} edited`);
  await page.getByRole("dialog").getByRole("button", {name: "Save", exact: true}).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.reload();
  expect((await db.softwareLicense.findUniqueOrThrow({where: {licenseId: saved.licenseId}})).softwareName).toBe(`${name} edited`);
  await expect(page.getByRole("button", {name: "Renew", exact: true})).toBeDisabled();
  expect((await page.request.post(`/api/v1/software-licenses/${saved.licenseId}/renew`, {headers})).status()).toBe(403);
  expect((await page.request.patch(`/api/v1/software-licenses/${saved.licenseId}`, {headers, data: {expiryDate: "2025-01-01"}})).status()).toBe(422);
  expect((await db.softwareLicense.findUniqueOrThrow({where: {licenseId: saved.licenseId}})).expiryDate.toISOString().slice(0,10)).toBe("2027-01-01");
});

test("serialized asset without category and official return browser download preserve transaction values", async ({page}) => {
  const code = `GAP-ASSET-${stamp}`;
  await page.goto("/assets/new");
  await page.locator("#assetCode").fill(code);
  await page.locator("#assetName").fill("Gap return fixture");
  await expect(page.locator("#categoryId")).toHaveCount(0);
  await page.getByRole("button", {name: "Register asset", exact: true}).click();
  await expect(page).toHaveURL(/\/assets\/\d+$/);
  const asset = await db.asset.findUniqueOrThrow({where: {assetCode: code}});
  expect(asset.categoryId).toBeNull();
  const employee = await page.request.post("/api/v1/employees", {headers, data: {employeeNumber: `GAP-RETURN-${stamp}`, fullName: "Gap Return Holder"}});
  expect(employee.status()).toBe(201);
  const employeeId = (await employee.json()).data.employeeId;
  for (const route of ["asset-issuances", "asset-returns"]) {
    const response = await page.request.post(`/api/v1/${route}`, {headers, data: {employeeId, receivingDepartment: "Acceptance department", referenceNumber: `${route}-${stamp}`, assets: [{assetId: String(asset.assetId)}]}});
    expect(response.status(), await response.text()).toBe(201);
  }
  await page.reload();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("tr").filter({has: page.getByText("RETURN", {exact: true})}).getByRole("button", {name: "Official XLSX", exact: true}).click();
  const download = await downloadPromise;
  const workbook = new ExcelJS.Workbook(); await workbook.xlsx.readFile((await download.path())!);
  const sheet = workbook.worksheets[0]!;
  expect(JSON.stringify(sheet.model)).toContain(code);
  expect(sheet.getCell("D21").text).toBe("Gap Return Holder");
  expect((await db.asset.findUniqueOrThrow({where: {assetId: asset.assetId},include: {assetTransactions: true}})).assetTransactions).toHaveLength(2);
});

test("employee reader cannot see personal fields or privileged navigation and cannot patch/delete", async ({page,browser}) => {
  const personalEmail = `private-${stamp}@example.test`;
  const response = await page.request.post("/api/v1/employees", {headers, data: {employeeNumber: `GAP-PRIVATE-${stamp}`, fullName: "Gap privacy fixture", personalEmail}});
  expect(response.status()).toBe(201); const id = (await response.json()).data.employeeId;
  const context = await browser.newContext({baseURL: process.env.WEB_ORIGIN, storageState: {cookies: [], origins: []}});
  try {
    expect((await context.request.post("/api/v1/auth/login", {headers, data: {username,password}})).status()).toBe(200);
    const result = await context.request.get(`/api/v1/employees/${id}`);
    expect(result.status()).toBe(200); expect(await result.text()).not.toContain(personalEmail);
    expect((await context.request.patch(`/api/v1/employees/${id}`, {headers,data: {fullName: "Unauthorized"}})).status()).toBe(403);
    expect((await context.request.delete(`/api/v1/employees/${id}`, {headers})).status()).toBe(403);
    const restricted = await context.newPage(); await restricted.goto("/employees");
    await expect(restricted.getByRole("heading", { name: "Employees", exact: true })).toBeVisible();
    await expect(restricted.getByRole("button", { name: "actions", exact: true })).toHaveCount(0);
    await expect(restricted.locator('a[href="/admin"]')).toHaveCount(0);
    expect((await db.employee.findUniqueOrThrow({where: {employeeId: BigInt(id)}})).fullName).toBe("Gap privacy fixture");
  } finally {await context.close();}
});

for (const report of ["inventory","asset-register","purchase-orders","contracts","invoices","employees","maintenance","software-licenses","document-metadata","audit-logs"]) {
  test(`Excel report ${report} opens as a workbook`, async ({page}) => {
    const response = await page.request.get(`/api/v1/reports/${report}?format=xlsx`);
    expect(response.status()).toBe(200);
    const workbook = new ExcelJS.Workbook(); await workbook.xlsx.load(new Uint8Array(await response.body()).buffer);
    expect(workbook.worksheets.length).toBeGreaterThan(0);
    expect(workbook.worksheets[0]!.rowCount).toBeGreaterThan(0);
  });
}

test("notification browser read persists and another recipient cannot read it", async ({page}) => {
  const admin = await db.user.findUniqueOrThrow({where: {username: "admin.dev"}});
  const other = await db.user.findUniqueOrThrow({where: {username}});
  const message = `Gap notification ${stamp}`;
  const data = {eventType: "LICENSE_EXPIRY", entityType: "software_license", entityId: stamp, dueOn: new Date("2026-12-20"), payload: {message}};
  const own = await db.notificationEvent.create({data: {...data, dedupeKey: `${stamp}-own`, recipientUserId: admin.userId}});
  const foreign = await db.notificationEvent.create({data: {...data, dedupeKey: `${stamp}-other`, recipientUserId: other.userId}});
  expect((await page.request.post(`/api/v1/notifications/${foreign.notificationEventId}/read`, {headers})).status()).toBe(404);
  await page.goto(`/notifications?search=${stamp}`);
  const card = page.locator("article").filter({hasText: message});
  await expect(card).toHaveCount(1);
  await card.getByRole("button", {name: "Mark read", exact: true}).click();
  await expect(card.getByRole("button", {name: "Mark read", exact: true})).toHaveCount(0);
  await page.reload();
  expect((await db.notificationEvent.findUniqueOrThrow({where: {notificationEventId: own.notificationEventId}})).readAt).not.toBeNull();
  expect((await db.notificationEvent.findUniqueOrThrow({where: {notificationEventId: foreign.notificationEventId}})).readAt).toBeNull();
});

for (const withEmail of [false, true]) test(`admin browser creates, edits and deactivates only a new fixture user ${withEmail ? "with email" : "without optional email"}`, async ({page,browser}) => {
  const user = `gap-ui-${stamp}-${withEmail ? "email" : "blank"}`;
  await page.goto("/admin");
  await page.getByRole("button", {name: "Create user", exact: true}).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#admin-username").fill(user);
  await dialog.locator("#admin-displayName").fill("Gap UI user");
  await dialog.locator("#admin-password").fill(password);
  if (withEmail) await dialog.locator("#admin-email").fill(`${user}@example.test`);
  await dialog.getByRole("button", {name: "Initial role", exact: true}).click();
  await page.getByRole("option", {name: username, exact: true}).click();
  const created = page.waitForResponse(r => r.url().endsWith("/api/v1/users") && r.request().method() === "POST");
  await dialog.getByRole("button", {name: "Create", exact: true}).click();
  expect((await created).status()).toBe(201);
  await page.reload();
  const row = page.getByRole("row").filter({hasText: user});
  await row.getByRole("button", {name: "Edit", exact: true}).click();
  await dialog.locator("#edit-displayName").fill("Gap UI user edited");
  await dialog.getByLabel("Active", {exact: true}).uncheck();
  await dialog.getByRole("button", {name: "Save", exact: true}).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  const persisted = await db.user.findUniqueOrThrow({where: {username: user}});
  expect(persisted.displayName).toBe("Gap UI user edited"); expect(persisted.isActive).toBe(false);
  const context = await browser.newContext({baseURL: process.env.WEB_ORIGIN, storageState: {cookies: [], origins: []}});
  try {expect((await context.request.post("/api/v1/auth/login", {headers,data: {username:user,password}})).status()).toBe(401);} finally {await context.close();}
});
