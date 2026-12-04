import { expect, test } from "@playwright/test";
import { apiGetEnvelope, apiPostEnvelope } from "./helpers/api";

async function selectEmployee(page: import("@playwright/test").Page, label: string, search: string) {
  await page.getByRole("button", { name: label }).click();
  await page.getByLabel("Filter options").fill(search);
  const option = page.getByRole("option", { name: new RegExp(search) });
  await expect(option).toBeVisible({ timeout: 15_000 });
  await option.click();
}

test.describe("Employee management", () => {
  test("creates a complete profile, finds it by exact identifier, and confirms safe removal", async ({
    page,
  }) => {
    const suffix = Date.now();
    const employeeNumber = `E2E-EMP-${suffix}`;
    const fullName = `Employee ${suffix}`;

    await page.goto("/employees/new");
    await page.getByLabel(/employee number/i).fill(employeeNumber);
    await page.getByLabel(/full name/i).fill(fullName);
    await page.getByLabel(/official phone/i).fill("+92 300 1234567");
    await page.getByLabel(/official email/i).fill(`work.${suffix}@example.test`);
    await page.getByLabel(/joining date/i).fill("2022-08-16");
    await page.getByLabel(/^cnic$/i).fill("12345-1234567-1");
    await page.getByLabel(/personal phone/i).fill("+92 301 7654321");
    await page.getByLabel(/personal email/i).fill(`personal.${suffix}@example.test`);
    await page.getByRole("button", { name: /create employee/i }).click();
    await expect(page).toHaveURL(/\/employees\/\d+$/, { timeout: 30_000 });

    const employeeId = page.url().split("/").pop() ?? "";
    await expect(page.getByText("1234512345671", { exact: true })).toBeVisible();
    await expect(page.getByText("2022-08-16", { exact: true })).toBeVisible();

    const employeeDetail = await apiGetEnvelope<{
      officialPhone: string;
      contactNumber: string;
      officialEmail: string;
      email: string;
    }>(page, `/employees/${employeeId}`);
    expect(employeeDetail.status).toBe(200);
    expect(employeeDetail.json.data.officialPhone).toBe(employeeDetail.json.data.contactNumber);
    expect(employeeDetail.json.data.officialEmail).toBe(employeeDetail.json.data.email);

    await page.goto("/employees");
    await page.getByRole("textbox", { name: "Search" }).fill(employeeNumber);
    await expect(page.getByText(fullName, { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.getByText(fullName, { exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/employees/${employeeId}$`));

    await page.getByRole("button", { name: /permanently remove/i }).click();
    const dialog = page.getByRole("dialog", { name: /permanently remove employee/i });
    await expect(dialog).toBeVisible();
    const removeButton = dialog.getByRole("button", { name: /permanently remove/i });
    await expect(removeButton).toBeDisabled();
    await dialog.getByLabel(/i understand that/i).check();
    await expect(removeButton).toBeEnabled();
    await removeButton.click();
    await expect(page).toHaveURL(/\/employees$/, { timeout: 30_000 });

    const deletedEmployee = await apiGetEnvelope(page, `/employees/${employeeId}`);
    expect(deletedEmployee.status).toBe(404);
  });

  test("does not offer removal when asset history is linked", async ({ page }) => {
    const suffix = Date.now();
    const employee = await apiPostEnvelope<{ employeeId: string }>(page, "/employees", {
      employeeNumber: `E2E-BLOCK-${suffix}`,
      fullName: `Blocked Employee ${suffix}`,
      department: "IT",
    });
    expect(employee.status).toBe(201);
    const category = await apiPostEnvelope<{ categoryId: string }>(page, "/asset-categories", {
      categoryName: `E2E-CAT-${suffix}`,
      description: "Employee deletion guard test",
    });
    expect(category.status).toBe(201);
    const asset = await apiPostEnvelope<{ assetId: string }>(page, "/assets", {
      assetCode: `E2E-AST-${suffix}`,
      assetName: "Employee deletion guard asset",
      categoryId: Number(category.json.data.categoryId),
    });
    expect(asset.status).toBe(201);
    const issuance = await apiPostEnvelope(page, "/asset-issuances", {
      employeeId: Number(employee.json.data.employeeId),
      receivingDepartment: "IT",
      referenceNumber: `E2E-ISS-${suffix}`,
      assets: [{ assetId: Number(asset.json.data.assetId) }],
    });
    expect(issuance.status).toBe(201);

    await page.goto("/asset-issuance");
    await selectEmployee(page, "Receiving employee", `E2E-BLOCK-${suffix}`);
    await expect(page.getByRole("button", { name: "Receiving employee" })).toContainText(
      `Blocked Employee ${suffix}`,
    );
    await page.getByRole("tab", { name: "Return assets" }).click();
    await selectEmployee(page, "Employee", `E2E-BLOCK-${suffix}`);
    await expect(page.getByRole("button", { name: "Employee" })).toContainText(
      `Blocked Employee ${suffix}`,
    );

    await page.goto(`/employees/${employee.json.data.employeeId}`);
    await page.getByRole("button", { name: /permanently remove/i }).click();
    const dialog = page.getByRole("dialog", { name: /permanently remove employee/i });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/assets currently assigned to this employee/i)).toBeVisible();
    await expect(dialog.getByText(/asset issuance or return history/i)).toBeVisible();
    await expect(dialog.getByRole("button", { name: /permanently remove/i })).toBeDisabled();
  });
});
