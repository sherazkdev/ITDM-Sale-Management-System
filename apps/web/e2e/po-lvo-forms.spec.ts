import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { apiPostEnvelope } from "./helpers/api";
import { pickSearchableSelect } from "./helpers/searchable-select";

for (const type of ["PO", "LVO"] as const) {
  test(`${type} form saves, reloads, edits lines, reports and guards deletion`, async ({ page }) => {
    const base = type === "PO" ? "/purchase-orders" : "/low-value-orders";
    const tag = `FORMS-${type}-${Date.now()}`;
    const vendor = `Browser Supplier ${tag}`;
    const employee = `Browser Requisitioner ${tag}`;
    const employeeNumber = `E-${tag}`;
    const expense = type === "PO" ? "OPEX" : "CAPEX";
    const plant = type === "PO" ? "P001" : "P002";
    expect((await apiPostEnvelope(page, "/vendors", { vendorName: vendor })).status).toBe(201);
    expect((await apiPostEnvelope(page, "/employees", { employeeNumber, fullName: employee })).status).toBe(201);

    await page.goto(`${base}/new?vendor=${encodeURIComponent(vendor)}`);
    await page.locator("#poNumber").fill(tag);
    await pickSearchableSelect(page, "Vendor", vendor, vendor);
    await page.getByLabel(/Order Date/).fill("2026-12-16");
    await page.getByLabel(/OPEX\/CAPEX/).selectOption(expense);
    await page.getByLabel(/Plant/).selectOption(plant);
    await page.getByLabel("PR Number").fill("PR-BROWSER-2");
    await page.getByLabel("Approved By").fill("External Approver");
    await page.getByLabel("G/L Account or Cost Center").fill("GL-BROWSER");
    await page.getByLabel("Order/Network").fill("NET-BROWSER");
    await pickSearchableSelect(page, "Requisitioner", type === "PO" ? employee : employeeNumber, employee);
    await page.getByLabel(/Currency/).fill("USD");
    for (const [index, name, itemType, quantity, price] of [
      [0, "Cable for browser acceptance", "goods", "2", "4.25"],
      [1, "Browser installation", "service", "1", "3.50"],
    ] as const) {
      await page.getByRole("button", { name: /add line/i }).first().click();
      await page.locator(`#line-${index}-description`).fill(name);
      await page.locator(`#line-${index}-type`).selectOption(itemType);
      await page.locator(`#line-${index}-uom`).fill("EA");
      await page.locator(`#line-${index}-qty`).fill(quantity);
      await page.locator(`#line-${index}-price`).fill(price);
    }
    await expect(page.getByTestId("po-new-total")).toContainText("$12");
    await page.getByRole("button", { name: type === "PO" ? "Create purchase order" : "Create Low Value Order", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/[0-9]+$`), { timeout: 60_000 });
    const detailUrl = page.url();
    await page.reload();
    for (const value of [expense, plant, "PR-BROWSER-2", "External Approver", "GL-BROWSER", "NET-BROWSER",
      `${employee} (${employeeNumber})`, "Browser installation"]) {
      await expect(page.getByText(value, { exact: true })).toBeVisible();
    }
    await page.getByRole("link", { name: "Edit", exact: true }).click();
    await page.getByLabel("Approved By").fill("Corrected Approver");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page).toHaveURL(detailUrl);
    await expect(page.getByText("Corrected Approver", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Edit line 1", exact: true }).click();
    const line = page.getByRole("dialog", { name: "Edit line" });
    await line.getByLabel("Quantity").fill("3");
    await line.getByRole("button", { name: "Save line" }).click();
    await expect(page.getByText("$16.25", { exact: true })).toBeVisible();

    await page.goto(`${base}?search=${tag}`);
    await page.getByRole("button", { name: /Export/ }).click();
    await page.getByRole("menuitem", { name: "CSV", exact: true }).hover();
    const download = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Apply current filters", exact: true }).click();
    const csv = await readFile(await (await download).path(), "utf8");
    const row = csv.split("\n").find((line) => line.includes(tag));
    expect(row).toContain("PR-BROWSER-2");
    expect(row).toContain("Cable for browser acceptance");
    expect(row).toContain("16.25");

    await page.goto(detailUrl);
    if (type === "LVO") {
      expect((await apiPostEnvelope(page, "/invoices", {
        invoiceNumber: `INV-${tag}`, purchaseOrderId: detailUrl.split("/").at(-1),
        invoiceDate: "2026-12-16", invoiceAmount: 5,
      })).status).toBe(201);
    }
    await page.getByRole("button", { name: "Delete order", exact: true }).click();
    await page.getByRole("dialog", { name: "Delete order?" }).getByRole("button", { name: "Delete order" }).click();
    if (type === "PO") {
      await expect(page).toHaveURL(new RegExp(`${base}$`));
    } else {
      await expect(page.getByText("Cannot delete an order linked to invoices", { exact: true })).toBeVisible();
      await expect(page).toHaveURL(detailUrl);
    }
  });
}
