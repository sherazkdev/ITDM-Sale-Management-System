// Runs only a test-owned frontend on 3042. Never stops operator-managed services.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createWriteStream, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const database = new URL(process.env.DATABASE_URL ?? "");
if (`${database.hostname}:${database.port}${database.pathname}` !== "127.0.0.1:55448/itdms_e2e_utf8") throw new Error("Only the existing disposable acceptance database is permitted");
const db = new pg.Client({ connectionString: database.href });
await db.connect();
try {
  const result = await db.query("SHOW data_directory");
  if (result.rows[0].data_directory.replaceAll("\\", "/") !== `${root.replaceAll("\\", "/")}/.reference/acceptance-20261204-pg`) throw new Error("Acceptance data directory mismatch");
} finally { await db.end(); }
if (!existsSync(path.join(root, "apps/web/.next-acceptance-5/BUILD_ID"))) throw new Error("Build 5 must be prepared separately first");
await new Promise((resolve, reject) => {
  const server = createServer(); server.once("error", reject);
  server.listen(3042, "127.0.0.1", () => server.close(resolve));
});
const env = { ...process.env, ITDMS_ACCEPTANCE_BUILD: "5", ITDMS_API_URL: "http://127.0.0.1:3040", WEB_ORIGIN: "http://127.0.0.1:3042", ITDMS_E2E_EXTERNAL_STACK: "1" };
const serverLog = createWriteStream(path.join(root, ".reference/live-ui-test-server.log"));
const server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", "3042"], { cwd: path.join(root, "apps/web"), env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
server.stdout.pipe(serverLog); server.stderr.pipe(serverLog);
try {
  let ready = false;
  for (let i = 0; i < 30; i++) {
    if (server.exitCode !== null) throw new Error("Test-owned frontend exited before readiness");
    try { ready = (await fetch(`${env.WEB_ORIGIN}/login`, { signal: AbortSignal.timeout(1500) })).ok; } catch { /* bounded readiness retry */ }
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("Test-owned frontend did not become ready");
  const child = spawn(process.execPath, [path.join(root, "node_modules/@playwright/test/cli.js"), "test", "e2e/live-list-regression.spec.ts", "e2e/final-delivery-gaps.spec.ts", "e2e/acceptance-gaps.spec.ts", "e2e/client-corrections.spec.ts", "--project=chromium-desktop", "--grep", "actual API records|failure is not empty|gives actionable|malformed null|finance corrections|contract browser edit|serialized asset without|read-only finance|USB to US", "--reporter=list", "--output=../../.reference/live-ui-regression-results"], { cwd: path.join(root, "apps/web"), env, windowsHide: true, stdio: "inherit" });
  process.exitCode = await new Promise((resolve, reject) => { child.once("error", reject); child.once("exit", code => resolve(code ?? 1)); });
} finally {
  // This handle belongs exclusively to the child above, never a discovered PID.
  if (server.exitCode === null) {
    await new Promise(resolve => { server.once("exit", resolve); server.kill(); });
  }
  serverLog.end();
}
