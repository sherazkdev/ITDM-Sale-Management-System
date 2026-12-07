import { test, expect } from "@playwright/test";

const registers = [
  { path: "/vendors", endpoint: "/vendors", label: "vendors", empty: "No vendors found", key: "vendorName" },
  { path: "/purchase-orders", endpoint: "/purchase-orders", label: "purchase orders", empty: "No purchase orders found", key: "poNumber", type: "PO" },
  { path: "/low-value-orders", endpoint: "/purchase-orders", label: "low value orders", empty: "No low value orders found", key: "poNumber", type: "LVO" },
  { path: "/contracts", endpoint: "/contracts", label: "contracts", empty: "No contracts found", key: "contractNumber" },
  { path: "/invoices", endpoint: "/invoices", label: "invoices", empty: "No invoices yet", key: "invoiceNumber" },
];

for (const register of registers) {
  test(`${register.path}: actual API records, pagination and refresh`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const response = page.waitForResponse(r => new URL(r.url()).pathname === `/api/v1${register.endpoint}`);
    await page.goto(register.path);
    const result = await response;
    expect(result.status()).toBe(200);
    const body = await result.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.meta.total).toBeGreaterThanOrEqual(body.data.length);
    if (register.type) {
      expect(new URL(result.url()).searchParams.get("orderType")).toBe(register.type);
      expect(body.data.every((row: { orderType: string }) => row.orderType === register.type)).toBe(true);
    }
    if (body.data.length) await expect(page.getByText(body.data[0][register.key], { exact: true }).first()).toBeVisible();
    else await expect(page.getByText(register.empty, { exact: true })).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "Unable to load" })).toHaveCount(0);
    const paged = await page.request.get(`/api/v1${register.endpoint}?page=2&pageSize=1${register.type ? `&orderType=${register.type}` : ""}`);
    expect(paged.status()).toBe(200);
    const second = await paged.json();
    expect(second.meta.page).toBe(2);
    expect(second.data.length).toBeLessThanOrEqual(1);
    await page.reload();
    if (body.data.length) await expect(page.getByText(body.data[0][register.key], { exact: true }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test(`${register.path}: failure is not empty; retry restores a valid empty result`, async ({ page }) => {
    let fail = true;
    await page.route(`**/api/v1${register.endpoint}?*`, route => route.fulfill({
      status: fail ? 500 : 200, contentType: "application/json",
      body: JSON.stringify(fail
        ? { success: false, error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" }, meta: { requestId: "list-regression" } }
        : { success: true, data: [], meta: { requestId: "list-regression", page: 1, pageSize: 20, total: 0 } }),
    }));
    await page.goto(register.path);
    await expect(page.getByRole("alert").filter({ hasText: "Unable to load" })).toContainText(`Unable to load ${register.label}`);
    await expect(page.getByRole("alert").filter({ hasText: "Unable to load" })).toContainText("list-regression");
    await expect(page.getByText(register.empty, { exact: true })).toHaveCount(0);
    await expect(page.locator("table")).toHaveCount(0);
    fail = false;
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.getByText(register.empty, { exact: true })).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "Unable to load" })).toHaveCount(0);
  });
}

for (const [status, message] of [[401, "Your session has expired"], [403, "You do not have permission"], [429, "Too many requests"]] as const) {
  test(`Vendors ${status} gives actionable guidance without an empty table`, async ({ page }) => {
    await page.route("**/api/v1/vendors?*", route => route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ success: false, error: { code: "TEST", message: "internal detail must not appear" }, meta: { requestId: "boundary-test" } }) }));
    await page.goto("/vendors");
    await expect(page.getByRole("alert").filter({ hasText: "Unable to load" })).toContainText(message);
    await expect(page.getByText("internal detail must not appear")).toHaveCount(0);
    await expect(page.locator("table")).toHaveCount(0);
  });
}

test("malformed null response is recoverable without an application crash", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/v1/vendors?*", route => route.fulfill({ status: 200, contentType: "application/json", body: "null" }));
  await page.goto("/vendors");
  await expect(page.getByRole("alert").filter({ hasText: "Unable to load" })).toContainText("Unable to load vendors");
  await expect(page.locator("table")).toHaveCount(0);
  expect(errors).toEqual([]);
});
