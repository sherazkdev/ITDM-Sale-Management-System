import { describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { pino } from "pino";
import { Writable } from "node:stream";
import { createApp } from "../../src/app.js";
import { loadEnv, resetEnvCache } from "../../src/shared/config/env.js";

describe("HTTP log redaction", () => {
  it("logs the route and status without credentials from the URL, headers or body", async () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        lines.push(String(chunk));
        cb();
      },
    });
    resetEnvCache();
    const env = loadEnv();
    const logger = pino({ level: "info" }, sink);
    const apiRouter = express.Router();
    apiRouter.post("/auth/probe", (_req, res) => {
      res.cookie("itdms_session", "SECRET_SESSION_TOKEN_VALUE_0123456789abcdef", { httpOnly: true });
      res.json({ ok: true });
    });
    apiRouter.post("/auth/failing-probe", () => {
      throw new Error("Synthetic failure containing TEST_ERROR_CREDENTIAL");
    });
    const app = createApp({ env, logger, apiRouter });
    await request(app)
      .post("/api/v1/auth/probe")
      .query({ password: "TEST_QUERY_CREDENTIAL" })
      .set("Cookie", "itdms_session=SECRET_REQUEST_COOKIE_abcdef0123456789")
      .set("Authorization", "Bearer SECRET_BEARER_abcdef")
      .set("Referer", "https://example.test/login?password=TEST_REFERRER_CREDENTIAL")
      .send({ password: "TEST_BODY_CREDENTIAL" })
      .expect(200);
    await request(app).post("/api/v1/auth/failing-probe").expect(500);
    const joined = lines.join("\n");
    expect(joined).toContain("request completed");
    expect(joined).toContain('"url":"/api/v1/auth/probe"');
    expect(joined).toContain('"statusCode":200');
    expect(joined).toContain("Unhandled error");
    expect(joined).not.toContain("SECRET_SESSION_TOKEN_VALUE");
    expect(joined).not.toContain("SECRET_REQUEST_COOKIE");
    expect(joined).not.toContain("SECRET_BEARER");
    expect(joined).not.toContain("TEST_QUERY_CREDENTIAL");
    expect(joined).not.toContain("TEST_REFERRER_CREDENTIAL");
    expect(joined).not.toContain("TEST_BODY_CREDENTIAL");
    expect(joined).not.toContain("TEST_ERROR_CREDENTIAL");
  });
});
