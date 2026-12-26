import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { pickSearchableSelect } from "./helpers/searchable-select";

const prisma = new PrismaClient();
test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.hostname !== "127.0.0.1" || url.port !== "55448" || !/^\/itdms_e2e(?:_utf8)?$/.test(url.pathname)) throw new Error("Acceptance tests require the verified disposable database on 55448");
  const rows = await prisma.$queryRaw<{data_directory: string}[]>`SHOW data_directory`;
  expect(rows[0]?.data_directory.replaceAll("\\", "/")).toContain("/.reference/acceptance-20261204-pg");
});
test.afterAll(async () => { await prisma.$disconnect(); });

test("USB to US to U to empty, rapid edits, paste/clear and navigation do not crash", async ({page}) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.stack ?? error.message));
  for (const route of ["/search", "/assets", "/employees"]) {
    await page.goto(route);
    const input = route === "/search" ? page.getByLabel("Global search", {exact: true}) : page.locator("main input").first();
    await input.fill("USB"); await input.press("End");
    for (const expected of ["US", "U", ""]) { await input.press("Backspace"); await expect(input).toHaveValue(expected); }
    for (const value of ["USB", "US", "U", "USB USB", "", "  ", "!%_", "اردو 💻", "no-such-fixture-xyz"]) await input.fill(value);
    await input.fill("");
    await page.reload();
    await expect(page.getByText(/application error/i)).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

for (const status of [400,401,403,404,429,500]) {
  test(`global search shows recoverable HTTP ${status} failure without application crash`, async ({page}) => {
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto("/search");
    await page.route("**/api/v1/search?*", route => route.fulfill({status, contentType: "application/json", body: JSON.stringify({success: false, error: {code: "TEST_ERROR", message: `Test service response ${status}`}, meta: {requestId: "acceptance-error-fixture"}})}));
    await page.getByLabel("Global search", {exact: true}).fill("USB");
    await expect(page.locator("main").getByRole("alert")).toContainText(`Test service response ${status}`);
    await expect(page.getByRole("button", {name: "Retry", exact: true})).toBeVisible();
    await page.unroute("**/api/v1/search?*");
    await page.getByRole("button", {name: "Retry", exact: true}).click();
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("changing scope during a delayed search and clearing cannot display stale results", async ({page}) => {
  await page.goto("/search");
  await page.route("**/api/v1/search?*", async route => {await new Promise(resolve => setTimeout(resolve, 700)); await route.continue().catch(() => undefined);});
  const input = page.getByLabel("Global search", {exact: true});
  await input.fill("USB");
  await page.getByLabel("Search scope").selectOption("employee");
  await input.fill("");
  await expect(page.getByText("Enter a search term to find records.")).toBeVisible();
  await expect(page.getByRole("link", {name: "Linked records"})).toHaveCount(0);
});

for (const type of ["PO", "LVO"] as const) {
  test(`${type}: browser creates multiple lines, persists, edits and lists`, async ({page}) => {
    const stamp = `${Date.now()}-${type}`; const vendor = `Browser Vendor ${stamp}`;
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.stack ?? error.message));
    await page.goto("/vendors/new");
    await page.getByLabel(/vendor name/i).fill(vendor);
    await page.getByRole("button", {name: /create vendor/i}).click();
    await expect(page).toHaveURL(/\/vendors\/\d+$/);
    const base = type === "LVO" ? "/low-value-orders" : "/purchase-orders";
    const number = `BROWSER-${stamp}`;
    await page.goto(`${base}/new?vendor=${encodeURIComponent(vendor)}`);
    await page.locator("#poNumber").fill(number);
    await pickSearchableSelect(page, "Vendor", vendor, vendor);
    await page.locator("#poDate").fill("2026-12-04");
    await page.locator("#expenseType").selectOption("OPEX");
    await page.locator("#plant").selectOption("P001");
    await page.locator("#currency").fill("PKR");
    for (const [description, price] of [["USB service fixture", "150000"], ["Delivery fixture", "50000"]]) {
      await page.getByRole("button", {name: /add line/i}).first().click();
      const inputs = page.locator('input[name^="lines."]');
      await inputs.locator('xpath=self::*[contains(@name,"description")]').last().fill(description!);
      await inputs.locator('xpath=self::*[contains(@name,"unitPrice")]').last().fill(price!);
    }
    const response = page.waitForResponse(r => r.url().endsWith(`/api/v1${base}`) && r.request().method() === "POST");
    await page.getByRole("button", {name: type === "LVO" ? "Create Low Value Order" : "Create purchase order", exact: true}).click();
    expect((await response).status()).toBe(201);
    await expect(page).toHaveURL(new RegExp(`${base}/[0-9]+$`));
    const stored = await prisma.purchaseOrder.findUniqueOrThrow({where: {poNumber: number}, include: {lines: true, vendor: true}});
    expect(stored.orderType).toBe(type); expect(stored.lines).toHaveLength(2); expect(Number(stored.totalAmount)).toBe(200000); expect(stored.vendor.vendorName).toBe(vendor);
    await page.reload(); await expect(page.getByRole("heading", {name: number, exact: true, level: 1})).toBeVisible();
    await page.getByRole("link", {name: "Edit", exact: true}).click();
    await page.getByLabel("Subject", {exact: true}).fill("Edited USB fixture");
    await page.getByRole("button", {name: "Save changes", exact: true}).click();
    await expect(page).toHaveURL(new RegExp(`${base}/[0-9]+$`));
    expect((await prisma.purchaseOrder.findUniqueOrThrow({where: {poNumber: number}})).subject).toBe("Edited USB fixture");
    await page.goto(`${base}?search=${encodeURIComponent(number)}`); await expect(page.getByRole("link", {name: number, exact: true})).toBeVisible();
    const other = type === "LVO" ? "/purchase-orders" : "/low-value-orders";
    await page.goto(`${other}?search=${encodeURIComponent(number)}`); await expect(page.getByRole("link", {name: number, exact: true})).toHaveCount(0);
    for (const suffix of ["", "/edit"]) {
      await page.goto(`${other}/${stored.purchaseOrderId}${suffix}`);
      await expect(page.locator("main").getByRole("alert")).toContainText("Order type does not match this workflow");
    }
    expect(errors).toEqual([]);
  });
}

test("mobile global search and dedicated LVO navigation remain usable", async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto("/search"); await expect(page.getByLabel("Global search", {exact: true})).toBeVisible();
  await page.getByLabel("Global search", {exact: true}).fill("USB");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  for (const route of ["/purchase-orders", "/purchase-orders/new", "/low-value-orders", "/low-value-orders/new"]) {
    await page.goto(route);
    await expect(page.locator("main h1")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), route).toBe(true);
  }
});
