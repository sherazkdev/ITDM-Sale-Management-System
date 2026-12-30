import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { apiGetEnvelope, apiPostEnvelope } from "./helpers/api";

async function createFixtures(page: Page) {
  const tag = String(Date.now());
  const employeeNumber = "E2E-INV-" + tag;
  const employee = await apiPostEnvelope<{ employeeId: string }>(page, "/employees", {
    employeeNumber, fullName: "Inventory Review Employee", department: "Site IT", designation: "Field Engineer",
  });
  expect(employee.status).toBe(201);
  return { tag, employeeNumber };
}

async function selectEmployee(page: Page, employeeNumber: string, returning = false) {
  await page.getByRole("button", { name: returning ? "Employee" : "Receiving employee", exact: true }).click();
  await page.getByLabel("Filter options").fill(employeeNumber);
  await page.getByRole("option", { name: new RegExp(employeeNumber) }).click();
  await expect(page.getByText("Field Engineer", { exact: true })).toBeVisible();
}

test("issues and returns a fixed asset from Inventory Forms and downloads the saved official form", async ({ page }) => {
  await page.goto("/employees");
  const { tag, employeeNumber } = await createFixtures(page);
  const assetCode = "E2E-INV-ASSET-" + tag;
  const asset = await apiPostEnvelope<{ assetId: string }>(page, "/assets", {
    assetCode, assetName: "Review Laptop", currentLocation: "Existing Warehouse",
  });
  expect(asset.status).toBe(201);

  await page.goto("/asset-issuance");
  await selectEmployee(page, employeeNumber);
  await expect(page.getByLabel("Department")).toHaveValue("Site IT");
  await page.getByLabel("Filter in-stock assets").fill(assetCode);
  await page.getByRole("checkbox", { name: new RegExp(assetCode) }).check();
  await expect(page.getByLabel("Location")).toHaveAttribute("placeholder", "Existing Warehouse");
  await page.getByLabel("Location").fill("Field Lab 12");
  await page.getByLabel("Items Condition").fill("Ready for dispatch");
  await page.getByRole("button", { name: "Review issue" }).click();
  await page.getByRole("button", { name: "Issue assets", exact: true }).click();
  await expect(page.getByText("Saved issuance", { exact: true })).toBeVisible();
  await expect(page.getByText("Field Lab 12", { exact: true })).toBeVisible();
  await expect(page.getByText("Ready for dispatch", { exact: true })).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: /official xlsx/i }).click();
  expect((await downloaded).suggestedFilename()).toMatch(/^ITDMS-issuance-.*\.xlsx$/);

  await page.getByRole("link", { name: "New movement" }).click();
  await page.getByRole("tab", { name: "Return assets" }).click();
  await selectEmployee(page, employeeNumber, true);
  await page.getByLabel("Filter issued assets").fill(assetCode);
  await page.getByRole("checkbox", { name: new RegExp(assetCode) }).check();
  await page.getByLabel("Items Condition").fill("Returned intact");
  await page.getByRole("button", { name: "Review return" }).click();
  await page.getByRole("button", { name: "Return assets", exact: true }).click();
  await expect(page.getByText("Saved return", { exact: true })).toBeVisible();
  await expect(page.getByText("Returned intact", { exact: true })).toBeVisible();
  const holder = await apiGetEnvelope<{ assetStatus: string }>(page, `/assets/${asset.json.data.assetId}/current-holder`);
  expect(holder.json.data.assetStatus).toBe("IN_STOCK");
});

test("reuses Inventory Forms for consumables, partial return and stock report", async ({ page }) => {
  await page.goto("/employees");
  const { tag, employeeNumber } = await createFixtures(page);
  const stockCode = "E2E-INV-STOCK-" + tag;
  const poNumber = "E2E-INV-PO-" + tag;
  const vendor = await apiPostEnvelope<{ vendorId: string }>(page, "/vendors", { vendorName: "Movement Vendor " + tag });
  expect(vendor.status).toBe(201);
  const po = await apiPostEnvelope<{ purchaseOrderId: string }>(page, "/purchase-orders", {
    orderType: "PO", poNumber, vendorId: vendor.json.data.vendorId, currency: "USD", poDate: "2026-10-20",
  });
  expect(po.status).toBe(201);
  const item = await apiPostEnvelope<{ stockItemId: string }>(page, "/non-asset-stock-items", {
    stockCode, itemName: "Review LAN Cable", quantityOnHand: 20, unitOfMeasure: "METER", notes: "Shielded cable",
    purchaseOrderId: po.json.data.purchaseOrderId,
  });
  expect(item.status).toBe(201);
  await page.goto("/asset-issuance");
  await page.getByLabel("Inventory type").selectOption("stock");
  await selectEmployee(page, employeeNumber);
  await page.getByLabel("Filter stock items").fill(stockCode);
  await page.getByRole("radio", { name: new RegExp(stockCode) }).check();
  await expect(page.getByText("Shielded cable", { exact: true })).toBeVisible();
  await expect(page.getByText(poNumber, { exact: true })).toBeVisible();
  await page.getByLabel(/quantity \(meter\)/i).fill("10");
  await page.getByLabel("Location").fill("Temporary Cable Store");
  await page.getByLabel("Items Condition").fill("New reel");
  await page.getByRole("button", { name: "Review issue" }).click();
  await page.getByRole("button", { name: "Issue stock", exact: true }).click();
  await expect(page.getByText("Saved issuance", { exact: true })).toBeVisible();
  await expect(page.getByText("New reel", { exact: true })).toBeVisible();
  let balance = await apiGetEnvelope<{ quantityAvailable: number }>(page, `/non-asset-stock-items/${item.json.data.stockItemId}`);
  expect(balance.json.data.quantityAvailable).toBe(10);

  await page.getByRole("link", { name: "New movement" }).click();
  await page.getByRole("tab", { name: "Return assets" }).click();
  await page.getByLabel("Inventory type").selectOption("stock");
  await selectEmployee(page, employeeNumber, true);
  await page.getByLabel("Filter stock items").fill(stockCode);
  await page.getByRole("radio", { name: new RegExp(stockCode) }).check();
  const quantity = page.getByLabel(/quantity \(meter\)/i);
  await quantity.fill("11");
  await page.getByRole("button", { name: "Review return" }).click();
  await expect(page.getByText("Return quantity exceeds outstanding stock for this employee.", { exact: true })).toBeVisible();
  await quantity.fill("3");
  await page.getByRole("button", { name: "Review return" }).click();
  await page.getByRole("button", { name: "Return stock", exact: true }).click();
  await expect(page.getByText("Saved return", { exact: true })).toBeVisible();
  await expect(page.getByText("3 METER", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(poNumber, { exact: true })).toBeVisible();
  balance = await apiGetEnvelope<{ quantityAvailable: number }>(page, `/non-asset-stock-items/${item.json.data.stockItemId}`);
  expect(balance.json.data.quantityAvailable).toBe(13);

  await page.getByRole("button", { name: "Stock report" }).click();
  await page.getByRole("menuitem", { name: "CSV", exact: true }).hover();
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "All records", exact: true }).click();
  const csv = await readFile(await (await downloading).path(), "utf8");
  expect(csv).toContain(stockCode);
  expect(csv).toContain("Temporary Cable Store");
  expect(csv).toContain("New reel");
  expect(csv.split("\n").filter((line) => line.includes(stockCode) && line.includes(poNumber))).toHaveLength(3);
});
