import { Router } from "express";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { envSchema } from "../../src/shared/config/env.js";
import { createLogger } from "../../src/shared/logging/logger.js";

describe("production reverse proxy configuration", () => {
  it.each([
    [undefined, false],
    ["0", false],
    ["1", 1],
  ] as const)("configures Express when ITDMS_TRUST_PROXY is %s", (setting, expected) => {
    const env = envSchema.parse({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://localhost/unused_fixture",
      SESSION_SECRET: "synthetic-fixture-secret-32-characters",
      LOG_LEVEL: "silent",
      ITDMS_TRUST_PROXY: setting,
    });
    const app = createApp({ env, logger: createLogger(env), apiRouter: Router() });
    expect(app.get("trust proxy")).toBe(expected);
  });
});
