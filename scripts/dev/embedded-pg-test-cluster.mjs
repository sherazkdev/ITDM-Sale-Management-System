#!/usr/bin/env node
/**
 * Disposable PostgreSQL cluster for API Vitest + Playwright E2E on machines without a
 * system PostgreSQL / Docker install (uses the `embedded-postgres` dev dependency).
 *
 * Safety rules:
 *  - Data directory MUST be passed explicitly (ITDMS_TEST_PG_DIR) and MUST NOT be the
 *    project's own `data/` or `apps/api/data/` directories (those may hold real dev data).
 *  - Only creates databases whose names start with `itdms_test` or `itdms_e2e`.
 *  - Binds to 127.0.0.1 on a non-default port (default 55440).
 *
 * Usage (keeps running until Ctrl+C / process kill):
 *   ITDMS_TEST_PG_DIR=C:/temp/itdms-pg-test node scripts/dev/embedded-pg-test-cluster.mjs
 *
 * Prints `ITDMS_TEST_PG_READY port=<port>` once databases exist.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const dir = process.env.ITDMS_TEST_PG_DIR;
const port = Number(process.env.ITDMS_TEST_PG_PORT ?? "55440");
const databases = (process.env.ITDMS_TEST_PG_DATABASES ?? "itdms_test,itdms_e2e")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

if (!dir) {
  console.error("ITDMS_TEST_PG_DIR is required (an empty or previously-created disposable directory).");
  process.exit(1);
}
const resolved = path.resolve(dir);
const forbidden = [path.join(repoRoot, "data"), path.join(repoRoot, "apps", "api", "data")].map((p) =>
  path.resolve(p).toLowerCase(),
);
if (forbidden.some((f) => resolved.toLowerCase() === f || resolved.toLowerCase().startsWith(f + path.sep))) {
  console.error(`Refusing to use project data directory as disposable test cluster: ${resolved}`);
  process.exit(1);
}
for (const db of databases) {
  if (!/^itdms_(test|e2e)[a-z0-9_]*$/.test(db)) {
    console.error(`Refusing to create non-test database name: ${db}`);
    process.exit(1);
  }
}

const alreadyInitialised = fs.existsSync(path.join(resolved, "PG_VERSION"));
const pg = new EmbeddedPostgres({
  databaseDir: resolved,
  port,
  user: "itdms",
  password: process.env.ITDMS_TEST_PG_PASSWORD ?? "itdms_test_only_password",
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => undefined,
});

if (!alreadyInitialised) {
  await pg.initialise();
}
await pg.start();
for (const db of databases) {
  try {
    await pg.createDatabase(db);
  } catch {
    // already exists
  }
}
console.log(`ITDMS_TEST_PG_READY port=${port} dir=${resolved} databases=${databases.join(",")}`);

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  try {
    await pg.stop();
  } finally {
    process.exit(0);
  }
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
setInterval(() => undefined, 60_000);
