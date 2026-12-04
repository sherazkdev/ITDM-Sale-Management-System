import { describe, expect, it } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import type { Request } from "express";
import {
  DEVELOPMENT_PER_SESSION_MAX,
  PRODUCTION_PER_ADDRESS_MAX,
  PRODUCTION_PER_SESSION_MAX,
  apiRateLimitKey,
  createApiRateLimiter,
  resolveApiRateLimitPolicy,
} from "../../src/shared/middleware/api-rate-limit.js";

const E2E_URL = "postgresql://u:p@127.0.0.1:55440/itdms_e2e?schema=public";
const DEV_URL = "postgresql://u:p@127.0.0.1:5433/itdms_dev?schema=public";

describe("API rate-limit policy (DEF-007)", () => {
  it("production ignores every override and keeps fixed ceilings", () => {
    const policy = resolveApiRateLimitPolicy({
      NODE_ENV: "production",
      ITDMS_API_RATE_LIMIT_MAX: "999999",
      HOST: "127.0.0.1",
      DATABASE_URL: E2E_URL,
    });
    expect(policy).toEqual({
      perSessionMax: PRODUCTION_PER_SESSION_MAX,
      perAddressMax: PRODUCTION_PER_ADDRESS_MAX,
      source: "production-fixed",
    });
  });

  it("non-production default is used when no override is set", () => {
    const policy = resolveApiRateLimitPolicy({ NODE_ENV: "development" });
    expect(policy.perSessionMax).toBe(DEVELOPMENT_PER_SESSION_MAX);
    expect(policy.source).toBe("development-default");
  });

  it("a lower override is always honoured", () => {
    expect(
      resolveApiRateLimitPolicy({ NODE_ENV: "development", ITDMS_API_RATE_LIMIT_MAX: "50" }).perSessionMax,
    ).toBe(50);
  });

  it("refuses to raise above the default on a non-loopback bind (fail closed)", () => {
    const policy = resolveApiRateLimitPolicy({
      NODE_ENV: "development",
      ITDMS_API_RATE_LIMIT_MAX: "100000",
      HOST: "0.0.0.0",
      DATABASE_URL: E2E_URL,
    });
    expect(policy.perSessionMax).toBe(DEVELOPMENT_PER_SESSION_MAX);
    expect(policy.source).toBe("development-default");
  });

  it("refuses to raise above the default against a non-test database (fail closed)", () => {
    const policy = resolveApiRateLimitPolicy({
      NODE_ENV: "development",
      ITDMS_API_RATE_LIMIT_MAX: "100000",
      HOST: "127.0.0.1",
      DATABASE_URL: DEV_URL,
    });
    expect(policy.perSessionMax).toBe(DEVELOPMENT_PER_SESSION_MAX);
  });

  it("allows a raised ceiling only for loopback + isolated itdms_e2e database", () => {
    const policy = resolveApiRateLimitPolicy({
      NODE_ENV: "development",
      ITDMS_API_RATE_LIMIT_MAX: "100000",
      HOST: "127.0.0.1",
      DATABASE_URL: E2E_URL,
    });
    expect(policy).toMatchObject({ perSessionMax: 100000, source: "isolated-test-override" });
  });
});

describe("API rate-limit key", () => {
  const token = "0Pw97Txx7fiQaMjWq9pN2BsysPfTtbgLFKcyacxmJls";
  const fakeReq = (cookies: Record<string, string>, ip = "127.0.0.1", auth?: string) =>
    ({
      cookies,
      ip,
      header: (name: string) => (name.toLowerCase() === "authorization" ? auth : undefined),
    }) as unknown as Request;

  it("keys by hashed session token and never exposes the token", () => {
    const key = apiRateLimitKey(fakeReq({ itdms_session: token }), "itdms_session");
    expect(key.startsWith("s:")).toBe(true);
    expect(key).not.toContain(token);
  });

  it("gives two sessions behind the same proxy address different buckets", () => {
    const a = apiRateLimitKey(fakeReq({ itdms_session: token }), "itdms_session");
    const b = apiRateLimitKey(fakeReq({ itdms_session: `${token}x` }), "itdms_session");
    expect(a).not.toBe(b);
  });

  it("falls back to the client address for missing or malformed tokens", () => {
    expect(apiRateLimitKey(fakeReq({}), "itdms_session")).toBe("ip:127.0.0.1");
    expect(apiRateLimitKey(fakeReq({ itdms_session: "short" }), "itdms_session")).toBe("ip:127.0.0.1");
  });
});

describe("API rate-limit middleware behaviour", () => {
  function app(env: NodeJS.ProcessEnv) {
    const a = express();
    a.use(cookieParser());
    a.use(createApiRateLimiter({ env }));
    a.get("/x", (_req, res) => res.json({ ok: true }));
    a.get("/health/live", (_req, res) => res.json({ ok: true }));
    return a;
  }

  it("throttles one session without throttling another session from the same address", async () => {
    const a = app({ NODE_ENV: "development", ITDMS_API_RATE_LIMIT_MAX: "2" });
    const s1 = "itdms_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    const s2 = "itdms_session=BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
    expect((await request(a).get("/x").set("Cookie", s1)).status).toBe(200);
    expect((await request(a).get("/x").set("Cookie", s1)).status).toBe(200);
    expect((await request(a).get("/x").set("Cookie", s1)).status).toBe(429);
    expect((await request(a).get("/x").set("Cookie", s2)).status).toBe(200);
  });

  it("enforces the per-address ceiling across rotating sessions", async () => {
    const a = app({ NODE_ENV: "development", ITDMS_API_RATE_LIMIT_MAX: "1" }); // address ceiling = 10
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const cookie = `itdms_session=${String(i).padStart(2, "0")}${"C".repeat(41)}`;
      statuses.push((await request(a).get("/x").set("Cookie", cookie)).status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });

  it("never limits health probes", async () => {
    const a = app({ NODE_ENV: "development", ITDMS_API_RATE_LIMIT_MAX: "1" });
    for (let i = 0; i < 5; i++) {
      expect((await request(a).get("/health/live")).status).toBe(200);
    }
  });
});
