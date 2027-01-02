import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { middleware } from "../src/middleware";
import { loginRedirectPath } from "../src/lib/auth/login-redirect";

const origin = "http://localhost:3011";

describe("login redirect", () => {
  it.each([
    [null, "/dashboard"],
    ["/employees/42", "/employees/42"],
    ["/employees/42?view=details#section", "/employees/42"],
    ["https://example.test/employees", "/dashboard"],
    ["//example.test/employees", "/dashboard"],
    ["/login", "/dashboard"],
    ["/api/v1/auth/me", "/dashboard"],
  ])("returns an application pathname for %s", (value, expected) => {
    expect(loginRedirectPath(value)).toBe(expected);
  });

  it("drops old credential parameters and keeps the intended pathname and reason", async () => {
    const url = new URL("/login", origin);
    url.searchParams.set("username", "synthetic-user");
    url.searchParams.set("password", "synthetic-marker");
    url.searchParams.set("redirect", "/employees?token=synthetic-marker");
    url.searchParams.set("reason", "session_expired");
    const response = await middleware(new NextRequest(url));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      origin + "/login?redirect=%2Femployees&reason=session_expired",
    );
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("turns a fallback form POST into a clean login navigation", async () => {
    const request = new NextRequest(origin + "/login", {
      method: "POST",
      body: new URLSearchParams({ password: "synthetic-marker" }),
    });
    const response = await middleware(request);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(origin + "/login");
  });

  it("keeps the path-only protected-page redirect", async () => {
    const response = await middleware(new NextRequest(origin + "/employees?search=fixture"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(origin + "/login?redirect=%2Femployees");
  });
});
