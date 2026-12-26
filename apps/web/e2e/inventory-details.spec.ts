import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { apiGetEnvelope, apiPostEnvelope } from "./helpers/api";

async function selectSubcategory(page: Page, name: string, search?: string) {
  await page.getByRole("button", { name: "Choose subcategory" }).click();
  if (search) await page.getByRole("textbox", { name: "Search subcategories" }).fill(search);
  await page.getByRole("menuitem", { name, exact: true }).click();
  await expect(page.getByLabel("Subcategory", { exact: true })).toHaveValue(name);
}

async function fillMetadata(page: Page, categoryName: string, identifierLabel: string) {
  await page.getByLabel("Items Type").selectOption("Hardware");
  await selectSubcategory(page, categoryName);
  await page.getByLabel("Make / Brand").fill("Test Brand");
  await page.getByLabel("Model", { exact: true }).fill("Test Model");
  await page.getByLabel(identifierLabel, { exact: true }).fill("TEST-IDENTIFIER");
  await page.getByLabel("Description", { exact: true }).fill("Inventory test description");
  await page.getByLabel("Item Value / Price").fill("25.75");
  await page.getByLabel("Date of Purchase").fill("2026-10-21");
  await page.getByLabel("Location", { exact: true }).fill("Mobile Field Depot 7");
}

test("adds and edits a fixed asset using the dynamic catalog and linked PO, then writes it off", async ({ page }) => {
  await page.goto("/assets");
  const tag = String(Date.now());
  const name = "Details Browser Laptop " + tag;
  const assetCode = "DETAILS-BROWSER-A-" + tag;
  const poNumber = "DETAILS-BROWSER-PO-" + tag;
  const vendor = await apiPostEnvelope<{ vendorId: string }>(page, "/vendors", { vendorName: "Details Browser Vendor " + tag });
  expect(vendor.status).toBe(201);
  const po = await apiPostEnvelope<{ purchaseOrderId: string }>(page, "/low-value-orders", {
    orderType: "LVO", poNumber, vendorId: vendor.json.data.vendorId, currency: "USD", poDate: "2026-10-20",
  });
  expect(po.status).toBe(201);
  const existingCategory = "Browser Saved Category " + tag;
  expect((await apiPostEnvelope(page, "/asset-categories", { categoryName: existingCategory })).status).toBe(201);

  await page.goto("/assets/new");
  await page.getByLabel(/asset code/i).fill(assetCode);
  await page.getByLabel(/asset name/i).fill(name);
  await page.getByRole("button", { name: "Purchase order" }).click();
  await page.getByLabel("Filter options").fill(poNumber);
  await page.getByRole("option", { name: new RegExp(poNumber) }).click();
  await fillMetadata(page, "Laptop", "Serial Number");
  await page.getByLabel("Subcategory", { exact: true }).fill("New Browser Catalog " + tag);
  await expect(page.getByLabel("Identifier", { exact: true })).toHaveValue("TEST-IDENTIFIER");
  await selectSubcategory(page, existingCategory, tag);
  await expect(page.getByLabel("Identifier", { exact: true })).toHaveValue("TEST-IDENTIFIER");
  await selectSubcategory(page, "Laptop");
  await expect(page.getByLabel("Serial Number", { exact: true })).toHaveValue("TEST-IDENTIFIER");
  await page.getByRole("button", { name: "Register asset" }).click();
  await expect(page).toHaveURL(/\/assets\/\d+$/, { timeout: 75_000 });
  await expect(page.getByRole("link", { name: poNumber }))
    .toHaveAttribute("href", `/low-value-orders/${po.json.data.purchaseOrderId}`);
  await expect(page.getByText("Inventory test description", { exact: true })).toBeVisible();
  await expect(page.getByText("25.75", { exact: true })).toBeVisible();
  await expect(page.getByText("Serial Number", { exact: true })).toBeVisible();
  const detailUrl = page.url();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await selectSubcategory(page, "Cellphone", "cell");
  await expect(page.getByLabel("IMEI Number", { exact: true })).toHaveValue("TEST-IDENTIFIER");
  await page.getByLabel("Location", { exact: true }).fill("Second Field Depot");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Second Field Depot", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(detailUrl);
  await expect(page.getByText("Cellphone", { exact: true })).toBeVisible();
  await expect(page.getByText("IMEI Number", { exact: true })).toBeVisible();
  await expect(page.getByText("TEST-IDENTIFIER", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: poNumber })).toBeVisible();
  await page.getByRole("button", { name: "Write-off", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Write-off asset" });
  await dialog.getByLabel(/reason/i).fill("Browser write-off test");
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("Browser write-off test", { exact: true })).toBeVisible();
  const id = detailUrl.split("/").pop();
  const saved = await apiGetEnvelope<{ assetCode: string; assetStatus: string }>(page, "/assets/" + id);
  expect(saved.json.data).toMatchObject({ assetCode, assetStatus: "WRITTEN_OFF" });
  const report = await apiGetEnvelope<{ header: string[]; rows: string[][] }>(page, "/reports/inventory");
  const row = report.json.data.rows.find((entry) => entry.includes(assetCode));
  expect(row?.[report.json.data.header.indexOf("identifierType")]).toBe("IMEI Number");
  expect(row?.[report.json.data.header.indexOf("itemIdentifier")]).toBe("TEST-IDENTIFIER");

  await page.goto("/assets");
  await page.getByRole("textbox", { name: "Search" }).fill(assetCode);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Status filter" }).click();
  await page.getByRole("option", { name: "Written off", exact: true }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
});

test("adds, edits and reports a consumable and writes off part of its stock", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const tag = String(Date.now());
  const stockCode = "DETAILS-BROWSER-S-" + tag;
  await page.goto("/assets/new?kind=non_asset");
  await page.getByLabel(/stock code/i).fill(stockCode);
  await page.getByLabel(/item name/i).fill("Details Browser Cable " + tag);
  await page.getByLabel(/quantity/i).fill("20");
  await page.getByLabel("Unit of measure").selectOption("METER");
  await fillMetadata(page, "HDMI Cable", "Part Number");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole("button", { name: "Save stock entry" }).click();
  await expect(page).toHaveURL(/\/assets\/non-asset\/\d+$/, { timeout: 75_000 });
  await expect(page.getByText("Part Number", { exact: true })).toBeVisible();
  await expect(page.locator('[aria-label="No linked purchase order"]')).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  expect(await page.getByRole("dialog").evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.getByLabel("Items Type").selectOption("Software");
  const customCategory = "Custom Cable " + tag;
  await page.getByLabel("Subcategory", { exact: true }).fill(customCategory);
  await expect(page.getByLabel("Identifier", { exact: true })).toHaveValue("TEST-IDENTIFIER");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(customCategory, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(customCategory, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await selectSubcategory(page, "HP Toners");
  await expect(page.getByLabel("Part Number", { exact: true })).toHaveValue("TEST-IDENTIFIER");
  await page.getByLabel("Model", { exact: true }).fill("Revised lot");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Revised lot", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Revised lot", { exact: true })).toBeVisible();
  await expect(page.getByText("Software", { exact: true })).toBeVisible();
  await expect(page.getByText("HP Toners", { exact: true })).toBeVisible();
  await expect(page.getByText("Part Number", { exact: true })).toBeVisible();
  await expect(page.getByText("TEST-IDENTIFIER", { exact: true })).toBeVisible();
  await expect(page.getByText("Mobile Field Depot 7", { exact: true })).toBeVisible();
  const id = page.url().split("/").pop();
  await page.getByRole("button", { name: "Write off", exact: true }).click();
  await page.getByLabel(/Quantity \(METER\)/).fill("3.5");
  await page.getByRole("button", { name: "Review write off stock" }).click();
  await page.getByRole("dialog", { name: "Write off stock" }).getByRole("button", { name: "Confirm" }).click();
  const saved = await apiGetEnvelope<{ quantityAvailable: number; quantityOnHand: number; unitOfMeasure: string }>(
    page, "/non-asset-stock-items/" + id,
  );
  await expect.poll(async () => (await apiGetEnvelope<{ quantityAvailable: number }>(page, "/non-asset-stock-items/" + id)).json.data.quantityAvailable).toBe(16.5);
  expect(saved.json.data).toMatchObject({ quantityOnHand: 20, unitOfMeasure: "METER" });
  await page.goto("/assets?view=non-asset");
  await page.getByRole("button", { name: "Export inventory" }).click();
  await page.getByRole("menuitem", { name: "CSV", exact: true }).hover();
  const incoming = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "All records", exact: true }).click();
  const csv = await readFile(await (await incoming).path(), "utf8");
  const row = csv.split("\n").find((line) => line.includes(stockCode));
  expect(row).toContain("Revised lot");
  expect(row).toContain("Mobile Field Depot 7");
  expect(row).toContain("25.75");
  expect(row).toContain("Part Number");
  expect(row).toContain("TEST-IDENTIFIER");
});
