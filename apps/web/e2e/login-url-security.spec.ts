import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] }, trace: "off", screenshot: "off" });

test("uses a body-only login, keeps the local redirect and excludes session secrets from URLs and reports", async ({ page }) => {
  const username = process.env.ITDMS_E2E_USER;
  const password = process.env.ITDMS_E2E_PASSWORD;
  test.skip(!username || !password, "Isolated test account required.");
  if (!username || !password) return;

  const navigations: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });

  await page.goto("/employees");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/login");
  const loginOrigin = new URL(page.url()).origin;
  expect(new URL(page.url()).searchParams.get("redirect")).toBe("/employees");
  expect(await page.locator("form").evaluate((form: HTMLFormElement) => form.method)).toBe("post");
  const userField = page.getByLabel("Username");
  const passwordField = page.locator("#password");
  await expect(passwordField).toBeEnabled();
  await userField.fill(username);
  await passwordField.fill(password);
  const loginResponse = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/v1/auth/login",
  );
  await passwordField.press("Enter");
  const login = await loginResponse;
  expect(login.status()).toBe(200);
  expect(login.request().method()).toBe("POST");
  expect(new URL(login.url()).search).toBe("");
  expect(login.headers()["cache-control"]).toBe("no-store");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/employees");
  expect(new URL(page.url()).origin).toBe(loginOrigin);

  const loginCookies = (await page.context().cookies()).filter((cookie) => cookie.httpOnly);
  expect(loginCookies.length > 0).toBe(true);
  const secrets = [password, ...loginCookies.map((cookie) => cookie.value)];
  const loginBody = await login.text();
  expect(secrets.every((secret) => !loginBody.includes(secret))).toBe(true);

  await page.goto(new URL("/settings/security", loginOrigin).href);
  expect(await page.locator("form").evaluate((form: HTMLFormElement) => form.method)).toBe("post");
  await page.goto(new URL("/admin", loginOrigin).href);
  await page.getByRole("button", { name: "Create user" }).click();
  const createUser = page.getByRole("dialog", { name: "Create user" });
  expect(await createUser.locator("form").evaluate((form: HTMLFormElement) => form.method)).toBe("post");
  await page.keyboard.press("Escape");
  await expect(createUser).toHaveCount(0);

  const fixture = "UAT-SEC-" + randomUUID();
  const created = await page.request.post(new URL("/api/v1/departments", loginOrigin).href, {
    data: { departmentCode: fixture, departmentName: fixture },
    headers: { "x-itdms-requested-with": "itdms" },
  });
  expect(created.status()).toBe(201);
  const report = await page.request.get(new URL("/api/v1/reports/audit-logs?format=csv", loginOrigin).href);
  expect(report.status()).toBe(200);
  const reportText = await report.text();
  expect(reportText.includes("department.create")).toBe(true);
  expect(secrets.every((secret) => !reportText.includes(secret))).toBe(true);

  await page.getByRole("button", { name: / account$/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/login");
  expect((await page.request.get(new URL("/api/v1/auth/me", loginOrigin).href)).status()).toBe(401);
  await page.goBack();
  expect(secrets.every((secret) => navigations.every((url) => !url.includes(secret) && !url.includes(encodeURIComponent(secret))))).toBe(true);
});

test("removes historical credential parameters and keeps the native fallback body-only", async ({ page }) => {
  const marker = randomUUID();
  const oldQuery = new URLSearchParams({ redirect: "/employees", password: marker });
  const response = await page.goto("/login?" + oldQuery);
  expect(response?.status()).toBe(200);
  expect(new URL(page.url()).search).toBe("?redirect=%2Femployees");
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");

  const fallback = await page.request.post("/login", {
    form: { username: "synthetic-user", password: marker },
    maxRedirects: 0,
  });
  expect(fallback.status()).toBe(303);
  const location = new URL(fallback.headers()["location"]!, page.url());
  expect(location.pathname).toBe("/login");
  expect(location.search).toBe("");
});
