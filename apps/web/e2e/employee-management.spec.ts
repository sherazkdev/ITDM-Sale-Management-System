import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { apiGetEnvelope, apiPostEnvelope, CSRF_HEADER } from "./helpers/api";

async function selectEmployee(page: import("@playwright/test").Page, label: string, search: string) {
  await page.getByRole("button", { name: label, exact: true }).click();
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
    const department = `UI Department ${suffix}`;
    const createdDepartment = await apiPostEnvelope<{ departmentId: string }>(page, "/departments", { departmentName: department });
    expect(createdDepartment.status).toBe(201);

    await page.goto("/employees/new");
    await page.getByRole("button", { name: /create employee/i }).click();
    await expect(page.getByText("Employee ID is required")).toBeVisible();
    await expect(page.getByText("Employee name is required")).toBeVisible();
    await page.getByLabel(/employee id/i).fill(employeeNumber);
    await page.getByLabel(/employee name/i).fill(fullName);
    await page.getByRole("button", { name: "Department", exact: true }).click();
    const departmentSearch = page.getByLabel("Filter options");
    if (await departmentSearch.isVisible().catch(() => false)) await departmentSearch.fill(department);
    await page.getByRole("option", { name: new RegExp(department) }).click();
    await page.getByLabel("Designation").fill("Support Engineer");
    const position = page.getByLabel("Position Package", { exact: true });
    await expect(position.locator("option:not([disabled])")).toHaveText(["Approved", "Not Approved"]);
    await position.selectOption("Approved");
    await page.getByLabel(/official contact number/i).fill("+92 300 1234567");
    await page.getByLabel(/official email/i).fill(`work.${suffix}@example.test`);
    await page.getByLabel(/joining date/i).fill("2022-08-16");
    const cnic = page.getByLabel(/^cnic$/i);
    await cnic.pressSequentially("37405");
    await expect(cnic).toHaveValue("37405-");
    await page.getByRole("button", { name: /create employee/i }).click();
    await expect(page.getByText("CNIC must contain exactly 13 digits")).toBeVisible();
    await cnic.press("End");
    await cnic.pressSequentially("1234567");
    await expect(cnic).toHaveValue("37405-1234567-");
    await cnic.pressSequentially("18X");
    await expect(cnic).toHaveValue("37405-1234567-1");
    await cnic.evaluate((element) => (element as HTMLInputElement).setSelectionRange(6, 6));
    await cnic.press("Backspace");
    await expect(cnic).toHaveValue("37401-2345671-");
    await cnic.evaluate((element) => (element as HTMLInputElement).setSelectionRange(5, 5));
    await cnic.press("Delete");
    await expect(cnic).toHaveValue("37401-345671");
    const digits = `5${String(suffix).slice(-12)}`;
    const display = (v: string) => `${v.slice(0, 5)}-${v.slice(5, 12)}-${v.slice(12)}`;
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    for (const paste of [digits, display(digits)]) {
      await page.evaluate((v) => navigator.clipboard.writeText(v), paste);
      await cnic.press("Control+a");
      await cnic.press("Control+v");
      await expect(cnic).toHaveValue(display(digits));
    }
    await page.getByLabel("Gender", { exact: true }).selectOption("Male");
    await page.getByLabel("Date of birth").fill("1990-02-01");
    await page.getByLabel("Address").fill("Synthetic address\nSecond line");
    await page.getByLabel(/personal contact number/i).fill("+92 301 7654321");
    await page.getByLabel(/personal email/i).fill(`personal.${suffix}@example.test`);
    const created = page.waitForResponse((response) =>
      response.request().method() === "POST" && response.url().endsWith("/api/v1/employees"),
      { timeout: 90_000 },
    );
    await page.getByRole("button", { name: /create employee/i }).click();
    expect((await created).status()).toBe(201);
    await expect(page).toHaveURL(/\/employees\/\d+$/, { timeout: 75_000 });

    const employeeId = page.url().split("/").pop() ?? "";
    await expect(page.getByText(display(digits), { exact: true })).toBeVisible();
    await expect(page.getByText("2022-08-16", { exact: true })).toBeVisible();

    const employeeDetail = await apiGetEnvelope<{
      officialPhone: string;
      contactNumber: string;
      officialEmail: string;
      email: string;
      departmentId: string;
      cnicNumber: string;
    }>(page, `/employees/${employeeId}`);
    expect(employeeDetail.status).toBe(200);
    expect(employeeDetail.json.data.officialPhone).toBe(employeeDetail.json.data.contactNumber);
    expect(employeeDetail.json.data.officialEmail).toBe(employeeDetail.json.data.email);
    expect(employeeDetail.json.data).toMatchObject({
      departmentId: createdDepartment.json.data.departmentId, cnicNumber: digits, gender: "Male",
      positionPackage: "Approved",
    });

    await page.goto("/employees");
    await page.getByRole("textbox", { name: "Search" }).fill(employeeNumber);
    await expect(page.getByText(fullName, { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.getByText(fullName, { exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/employees/${employeeId}$`));

    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.getByRole("dialog", { name: "Edit employee" });
    await expect(editor.getByLabel("Employee ID")).toHaveAttribute("readonly", "");
    await expect(editor.getByLabel("Gender")).toHaveValue("Male");
    await expect(editor.getByLabel("CNIC")).toHaveValue(display(digits));
    const amended = `6${digits.slice(1)}`;
    await editor.getByLabel("CNIC").fill(amended);
    await editor.getByLabel("Gender").selectOption("Female");
    await editor.getByLabel("Personal contact number").fill("+92 301 9999999");
    const patch = page.waitForRequest((request) =>
      request.method() === "PATCH" && request.url().endsWith(`/api/v1/employees/${employeeId}`),
    );
    await editor.getByRole("button", { name: "Save changes" }).click();
    expect((await patch).postDataJSON()).toEqual({
      cnicNumber: amended, gender: "Female", personalPhone: "+92 301 9999999",
    });
    await expect(editor).toBeHidden();
    await page.reload();
    for (const value of ["Female", display(amended), department, "Support Engineer", "Approved",
      "2022-08-16", "1990-02-01", "+92 301 9999999", "+92 300 1234567", `work.${suffix}@example.test`,
      `personal.${suffix}@example.test`]) {
      await expect(page.getByText(value, { exact: true })).toBeVisible();
    }

    await page.goto("/reports");
    const card = page.locator("main .grid > div").filter({ has: page.getByRole("heading", { name: "Employee register", exact: true }) }).last();
    for (const [format, signature] of [["CSV", employeeNumber], ["XLSX", "PK"], ["PDF", "%PDF"]] as const) {
      const download = page.waitForEvent("download");
      await card.getByRole("button", { name: format, exact: true }).click();
      const bytes = await readFile(await (await download).path());
      if (format === "CSV") {
        const row = bytes.toString("utf8").split("\n").find((line) => line.includes(signature));
        for (const field of [fullName, department, "Support Engineer", "Approved", "2022-08-16", display(amended),
          `work.${suffix}@example.test`, `personal.${suffix}@example.test`, "1990-02-01", "Female", "Synthetic address"]) {
          expect(row).toContain(field);
        }
      } else expect(bytes.toString("ascii", 0, signature.length)).toBe(signature);
    }
    await page.goto(`/employees/${employeeId}`);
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

  test("keeps saved legacy gender on mobile and preserves the requisitioner workflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const suffix = Date.now();
    const employeeNumber = `E2E-MOBILE-${suffix}`;
    const fullName = `Mobile Employee ${suffix}`;
    const fixture = await apiPostEnvelope<{ employeeId: string }>(page, "/employees", {
      employeeNumber, fullName, gender: "Historical value", positionPackage: "Not Approved",
    });
    expect(fixture.status).toBe(201);
    const employeeId = fixture.json.data.employeeId;
    for (const [path, title] of [
      ["/employees", "Employees"], ["/employees/new", "Add employee"],
      [`/employees/${employeeId}`, fullName], ["/reports", "Reports & exports"],
    ]) {
      await page.goto(path!);
      await expect(page.getByRole("heading", { name: title, exact: true, level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await page.goto(`/employees/${employeeId}`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.getByRole("dialog", { name: "Edit employee" });
    await expect(editor.getByLabel("Gender")).toHaveValue("Historical value");
    await expect(editor.getByRole("option", { name: "Historical value (saved value)" })).toBeDisabled();
    expect(await editor.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
    await editor.getByLabel("Designation").fill("Updated from mobile");
    await editor.getByRole("button", { name: "Save changes" }).click();
    await expect(editor).toBeHidden();
    await page.reload();
    await expect(page.getByText("Historical value", { exact: true })).toBeVisible();
    await expect(page.getByText("Not Approved", { exact: true })).toBeVisible();
    for (const path of ["/purchase-orders/new", "/low-value-orders/new"]) {
      await page.goto(path);
      await selectEmployee(page, "Requisitioner", employeeNumber);
      await expect(page.getByRole("button", { name: "Requisitioner", exact: true })).toContainText(fullName);
    }
    const preserved = await page.request.get(`/api/v1/employees/${employeeId}`, { headers: CSRF_HEADER });
    expect((await preserved.json()).data.gender).toBe("Historical value");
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
