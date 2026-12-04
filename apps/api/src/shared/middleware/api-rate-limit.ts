import { createHash } from "node:crypto";
import type { Request, RequestHandler } from "express";
import rateLimit from "express-rate-limit";

/**
 * Broad API abuse protection — login and password changes have dedicated limiters.
 *
 * DEF-007 (Phase 01): every browser request reaches the API through the Next.js route proxy
 * on 127.0.0.1, so keying only on `req.ip` put every user (and every Playwright test) in ONE
 * bucket — the whole organisation shared 600 requests / 15 min in production. Requests are now
 * keyed per session (SHA-256 of the session token, never the token itself) with an outer
 * per-client-address ceiling so cookie rotation cannot bypass the limit.
 */

export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
/** Production per-session ceiling (unchanged from the previous per-IP production value). */
export const PRODUCTION_PER_SESSION_MAX = 600;
/** Production per-client-address ceiling (all sessions behind one proxy address combined). */
export const PRODUCTION_PER_ADDRESS_MAX = 6000;
/** Non-production default per-session ceiling. */
export const DEVELOPMENT_PER_SESSION_MAX = 20000;

const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,256}$/;
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);
const ISOLATED_TEST_DB = /^itdms_(e2e|test)[a-z0-9_]*$/;

export type ApiRateLimitPolicy = {
  perSessionMax: number;
  perAddressMax: number;
  source: "production-fixed" | "development-default" | "development-override" | "isolated-test-override";
};

function databaseName(url: string | undefined): string {
  if (!url) return "";
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  } catch {
    return "";
  }
}

/**
 * Resolves limits. Fail-closed rules:
 *  - NODE_ENV=production → fixed constants; env overrides are ignored.
 *  - Otherwise ITDMS_API_RATE_LIMIT_MAX may LOWER the default freely, but may only RAISE it above
 *    the development default when the server is bound to loopback AND DATABASE_URL targets an
 *    isolated `itdms_e2e*` / `itdms_test*` database (explicit startup config, not a request header).
 */
export function resolveApiRateLimitPolicy(env: NodeJS.ProcessEnv = process.env): ApiRateLimitPolicy {
  if (env.NODE_ENV === "production") {
    return {
      perSessionMax: PRODUCTION_PER_SESSION_MAX,
      perAddressMax: PRODUCTION_PER_ADDRESS_MAX,
      source: "production-fixed",
    };
  }
  const requested = Number(env.ITDMS_API_RATE_LIMIT_MAX);
  if (!env.ITDMS_API_RATE_LIMIT_MAX || !Number.isFinite(requested) || requested < 1) {
    return {
      perSessionMax: DEVELOPMENT_PER_SESSION_MAX,
      perAddressMax: DEVELOPMENT_PER_SESSION_MAX * 10,
      source: "development-default",
    };
  }
  const perSessionMax = Math.floor(requested);
  if (perSessionMax <= DEVELOPMENT_PER_SESSION_MAX) {
    return { perSessionMax, perAddressMax: perSessionMax * 10, source: "development-override" };
  }
  const isolated =
    LOOPBACK_HOSTS.has((env.HOST ?? "").trim().toLowerCase()) &&
    ISOLATED_TEST_DB.test(databaseName(env.DATABASE_URL));
  if (!isolated) {
    return {
      perSessionMax: DEVELOPMENT_PER_SESSION_MAX,
      perAddressMax: DEVELOPMENT_PER_SESSION_MAX * 10,
      source: "development-default",
    };
  }
  return { perSessionMax, perAddressMax: perSessionMax * 10, source: "isolated-test-override" };
}

function sessionToken(req: Request, cookieName: string): string | undefined {
  const header = req.header("authorization");
  if (header?.startsWith("Bearer ")) {
    const bearer = header.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[cookieName];
  return typeof value === "string" ? value : undefined;
}

/** Limiter key: hashed session token when well-formed, otherwise the client address. */
export function apiRateLimitKey(req: Request, cookieName: string): string {
  const token = sessionToken(req, cookieName);
  if (token && SESSION_TOKEN_PATTERN.test(token)) {
    return `s:${createHash("sha256").update(token).digest("hex").slice(0, 40)}`;
  }
  return `ip:${req.ip ?? "unknown"}`;
}

function isHealthPath(req: Request): boolean {
  return req.path.startsWith("/health");
}

export function createApiRateLimiter(
  options: { cookieName?: string; env?: NodeJS.ProcessEnv } = {},
): RequestHandler[] {
  const env = options.env ?? process.env;
  const cookieName = options.cookieName ?? env.SESSION_COOKIE_NAME ?? "itdms_session";
  const policy = resolveApiRateLimitPolicy(env);

  const perAddress = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: policy.perAddressMax,
    standardHeaders: false,
    legacyHeaders: false,
    keyGenerator: (req) => `addr:${req.ip ?? "unknown"}`,
    skip: isHealthPath,
  });
  const perSession = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: policy.perSessionMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => apiRateLimitKey(req, cookieName),
    skip: isHealthPath,
  });
  return [perAddress, perSession];
}
