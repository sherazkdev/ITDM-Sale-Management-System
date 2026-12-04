import { describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { pino } from "pino";
import { Writable } from "node:stream";
import { createApp } from "../../src/app.js";
import { loadEnv, resetEnvCache } from "../../src/shared/config/env.js";

describe("HTTP log redaction", () => {
  it("never writes Cookie, Authorization or Set-Cookie values to the request log", async () => {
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
    apiRouter.get("/probe", (_req, res) => {
      res.cookie("itdms_session", "SECRET_SESSION_TOKEN_VALUE_0123456789abcdef", { httpOnly: true });
      res.json({ ok: true });
    });
    const app = createApp({ env, logger, apiRouter });
    await request(app)
      .get("/api/v1/probe")
      .set("Cookie", "itdms_session=SECRET_REQUEST_COOKIE_abcdef0123456789")
      .set("Authorization", "Bearer SECRET_BEARER_abcdef")
      .expect(200);
    const joined = lines.join("\n");
    expect(joined).toContain("request completed");
    expect(joined).not.toContain("SECRET_SESSION_TOKEN_VALUE");
    expect(joined).not.toContain("SECRET_REQUEST_COOKIE");
    expect(joined).not.toContain("SECRET_BEARER");
  });
});
