// Read-only metadata inspection. No .env loading, migrations, resets or customer rows.
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";

const migrationsDir = fileURLToPath(new URL("../../apps/api/prisma/migrations/", import.meta.url));
const migrations = readdirSync(migrationsDir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => {
  const sql = readFileSync(`${migrationsDir}/${d.name}/migration.sql`);
  return { name: d.name, sha256: createHash("sha256").update(sql).digest("hex") };
}).sort((a, b) => a.name.localeCompare(b.name));

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL must already be supplied securely by the operator");
  const url = new URL(process.env.DATABASE_URL);
  if (!/^postgres(ql)?:$/.test(url.protocol)) throw new Error("PostgreSQL connection required");
  if (url.searchParams.has("schema") && url.searchParams.get("schema") !== "public") throw new Error("Only public schema inspection is supported");
  url.searchParams.delete("schema");
  const db = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 10000 });
  await db.connect();
  try {
    await db.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await db.query("SET LOCAL statement_timeout = '15s'");
    await db.query("SET LOCAL search_path = public");
    const historyExists = (await db.query("SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS present")).rows[0].present;
    const history = historyExists ? (await db.query('SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at')).rows : [];
    const columns = (await db.query("SELECT table_name, column_name, is_nullable, data_type FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, ordinal_position")).rows;
    const extensions = (await db.query("SELECT name, installed_version FROM pg_available_extensions WHERE name='pg_trgm'")).rows;
    const constraints = (await db.query("SELECT count(*)::int AS count FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated")).rows[0].count;
    const usdRows = columns.some(c => c.table_name === "purchase_orders" && c.column_name === "currency")
      ? (await db.query('SELECT count(*)::int AS count FROM "purchase_orders" WHERE upper("currency")=\'USD\'')).rows[0].count : null;
    const accessFingerprints = {};
    // Fixed allowlist, never a caller-provided SQL identifier. Only digests/counts leave PostgreSQL.
    for (const table of ["roles", "permissions", "role_permissions", "user_roles"]) {
      if (columns.some(c => c.table_name === table)) {
        accessFingerprints[table] = (await db.query(`SELECT count(*)::int AS count, md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text, '[]')) AS digest FROM "${table}" t`)).rows[0];
      }
    }
    const report = {
      timestamp: new Date().toISOString(), readOnly: true, historyExists,
      target: { host: url.hostname, port: url.port || "5432", database: decodeURIComponent(url.pathname.slice(1)), schema: "public" },
      migrations: migrations.map(m => {
        const records = history.filter(r => r.migration_name === m.name && !r.rolled_back_at);
        const finished = records.find(r => r.finished_at);
        return { ...m, state: records.some(r => !r.finished_at) ? "FAILED_OR_IN_PROGRESS" : finished ? (finished.checksum === m.sha256 ? "APPLIED" : "CHECKSUM_MISMATCH") : "PENDING_OR_UNRECORDED" };
      }),
      unknownMigrations: history.filter(r => !migrations.some(m => m.name === r.migration_name)).map(r => r.migration_name),
      columns, extensions, accessFingerprints, unvalidatedConstraints: constraints, existingUsdOrdersAtRiskOfLegacyBackfill: usdRows,
      note: "PENDING_OR_UNRECORDED is not permission to deploy. Compare physical schema, failed migrations and backup evidence first. No business records or credentials are printed.",
    };
    await db.query("ROLLBACK");
    console.log(JSON.stringify(report, null, 2));
  } finally { await db.end(); }
}
main().catch(error => {
  // Avoid echoing connection strings, server errors or SQL parameters.
  console.error(JSON.stringify({ result: "BLOCKED", code: typeof error.code === "string" ? error.code : "INSPECTION_FAILED", action: "Check connection and metadata permissions; no migration was run." }));
  process.exitCode = 1;
});
