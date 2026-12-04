import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { ensureTestDatabase } from "../integration/global-setup-db.js";

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const prepareLockFile = path.join(os.tmpdir(), "itdms-prepare-test-db.lock");

let prepared = false;

async function ensurePostgresTestDatabase(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url || !url.includes("itdms_test")) {
    return;
  }
  const admin = new pg.Client({
    connectionString: url.replace(/\/itdms_test(\?|$)/, "/postgres$1"),
  });
  try {
    await admin.connect();
    const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'itdms_test'");
    if (exists.rowCount === 0) {
      await admin.query("CREATE DATABASE itdms_test OWNER itdms");
    }
  } finally {
    await admin.end().catch(() => undefined);
  }
}

async function acquirePrepareLock(): Promise<() => void> {
  const deadline = Date.now() + 180_000;
  while (true) {
    try {
      const fd = fs.openSync(prepareLockFile, "wx");
      fs.writeFileSync(fd, String(process.pid));
      return () => {
        fs.closeSync(fd);
        fs.rmSync(prepareLockFile, { force: true });
      };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "EEXIST") throw err;
      try {
        const age = Date.now() - fs.statSync(prepareLockFile).mtimeMs;
        if (age > 90_000) fs.rmSync(prepareLockFile, { force: true });
      } catch {
        // The holder released the lock between the failed create and the stat.
      }
      if (Date.now() > deadline) {
        throw new Error("Timed out waiting for the test database prepare lock");
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
}

/**
 * Local CLI entry points (avoids `npx` resolution, which costs tens of seconds per call on
 * low-RAM Windows hosts and was multiplied by every API test file — DEF-012).
 */
function resolveCli(relative: string): string | null {
  for (const base of [apiRoot, path.resolve(apiRoot, "..", "..")]) {
    const candidate = path.join(base, "node_modules", relative);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function prismaCommand(args: string): string {
  const cli = resolveCli(path.join("prisma", "build", "index.js"));
  return cli ? `"${process.execPath}" "${cli}" ${args}` : `npx prisma ${args}`;
}

function seedCommand(): string {
  const tsx = resolveCli(path.join("tsx", "dist", "cli.mjs"));
  return tsx ? `"${process.execPath}" "${tsx}" prisma/seed.ts` : "npx prisma db seed";
}

/** True when every local migration folder is recorded as finished in `_prisma_migrations`. */
async function allMigrationsApplied(url: string): Promise<boolean> {
  const migrationsDir = path.join(apiRoot, "prisma", "migrations");
  const local = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
  const client = new pg.Client({ connectionString: url.replace(/\?.*$/, "") });
  try {
    await client.connect();
    const res: { rows: Array<{ migration_name: string }> } = await client.query(
      "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL",
    );
    const applied = new Set(res.rows.map((r: { migration_name: string }) => r.migration_name));
    return local.every((name) => applied.has(name));
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

function runPrismaStep(command: string, env: NodeJS.ProcessEnv): void {
  let lastDetail = "";
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      execSync(command, {
        cwd: apiRoot,
        stdio: "pipe",
        env,
        timeout: 180_000,
      });
      return;
    } catch (err) {
      const failure = err as { stderr?: Buffer; message?: string; killed?: boolean };
      lastDetail = failure.stderr?.toString() || failure.message || String(err);
      const retryable = /advisory|lock timeout|ECONNREFUSED|starting up|P1001|P1002/i.test(lastDetail);
      if (!retryable || attempt === 2) {
        throw new Error(`${command} failed: ${lastDetail.slice(0, 700)}`);
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1_500);
    }
  }
}

export async function prepareTestDatabase(): Promise<void> {
  await ensureTestDatabase();
  await ensurePostgresTestDatabase();
  if (prepared) {
    return;
  }
  const release = await acquirePrepareLock();
  try {
    if (prepared) return;
    const seedEnv = {
      ...process.env,
      SEED_ADMIN_USERNAME: "admin.dev",
      SEED_ADMIN_PASSWORD: "ChangeMe_DevOnly!",
    };
    const url = process.env.DATABASE_URL ?? "";
    if (!url || !(await allMigrationsApplied(url))) {
      runPrismaStep(prismaCommand("migrate deploy"), seedEnv);
    }
    // Seed on every test file: it restores the admin user and system-role permissions that
    // earlier files may have changed, so test isolation semantics are unchanged.
    runPrismaStep(seedCommand(), seedEnv);
    prepared = true;
  } finally {
    release();
  }
}
