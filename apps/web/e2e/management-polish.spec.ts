import { expect, test } from "@playwright/test";
import { apiPostEnvelope } from "./helpers/api";

test("the movement Edit Picker stays usable on a short, narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 360 });
  await page.goto("/asset-issuance");
  const tag = Date.now();
  const employee = await apiPostEnvelope<{ employeeId: string }>(page, "/employees", {
    employeeNumber: `PICKER-${tag}`, fullName: "Picker layout fixture", department: "IT",
  });
  expect(employee.status).toBe(201);
  const references = [`PICKER-${tag}-A`, `PICKER-${tag}-B`];
  for (const referenceNumber of references) {
    const asset = await apiPostEnvelope<{ assetId: string }>(page, "/assets", {
      assetCode: referenceNumber, assetName: "Picker fixture asset",
    });
    expect(asset.status).toBe(201);
    const issued = await apiPostEnvelope(page, "/asset-issuances", {
      employeeId: employee.json.data.employeeId,
      referenceNumber,
      assets: [{ assetId: asset.json.data.assetId }],
    });
    expect(issued.status).toBe(201);
  }

  const actions = page.getByRole("button", { name: "actions", exact: true });
  const openPicker = async () => {
    await actions.click();
    await page.getByRole("menuitem", { name: /edit movement/ }).click();
    return page.getByRole("dialog", { name: "select movement to edit" });
  };
  const dialog = await openPicker();
  const search = dialog.getByRole("textbox", { name: "Search movement records" });
  await expect(search).toBeFocused();
  await expect(dialog.getByRole("button", { name: "edit selected" })).toBeDisabled();
  await search.fill(`PICKER-${tag}`);
  for (const reference of references) {
    await dialog.getByRole("radio", { name: new RegExp(reference) }).check();
    await expect(dialog.getByRole("radio", { checked: true })).toHaveCount(1);
  }
  const bounds = await dialog.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
  expect(await dialog.evaluate((element) =>
    element.scrollHeight <= element.clientHeight || ["auto", "scroll"].includes(getComputedStyle(element).overflowY),
  )).toBe(true);
  const submit = dialog.getByRole("button", { name: "edit selected" });
  await expect(submit).toBeEnabled();
  const footerAction = await submit.boundingBox();
  expect(footerAction).not.toBeNull();
  expect(footerAction!.y + footerAction!.height).toBeLessThanOrEqual(bounds!.y + bounds!.height);
  await dialog.getByRole("button", { name: "cancel", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(actions).toBeFocused();

  await openPicker();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(actions).toBeFocused();
  await openPicker();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(actions).toBeFocused();

  await openPicker();
  await search.fill(references[0]!);
  await dialog.getByRole("radio", { name: new RegExp(references[0]!) }).check();
  await dialog.getByRole("button", { name: "edit selected" }).click();
  await expect(page).toHaveURL(/\/asset-issuance\?.*edit=1/);
  await expect(page.getByRole("heading", { name: "Edit inventory form" })).toBeVisible();
  await expect(page.getByLabel("Reference")).toHaveValue(references[0]!);
});
