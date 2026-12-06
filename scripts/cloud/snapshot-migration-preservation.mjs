// READ ONLY: compare every pre-existing public business-table field without exporting row contents.
// Usage: node ... --out PRIVATE_FILE [--baseline PRIVATE_BEFORE_FILE]
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const args = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1];
const ident = name => '"' + name.replaceAll('"', '""') + '"';
async function main() {
  if (!args.includes("--out") || !option("--out")) throw Error("Output required");
  const output = resolve(option("--out"));
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const within = relative(root, output);
  if (!within.startsWith(`..${sep}`) && !within.startsWith(`.reference${sep}`)) throw Error("Evidence must be outside Git or in ignored .reference");
  const baseline = args.includes("--baseline") ? JSON.parse(readFileSync(option("--baseline"), "utf8")) : undefined;
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!/^postgres(ql)?:$/.test(url.protocol)) throw Error("PostgreSQL URL required");
  if (url.searchParams.has("schema") && url.searchParams.get("schema") !== "public") throw Error("Only public schema supported");
  url.searchParams.delete("schema");
  const db = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 10000 });
  await db.connect();
  try {
    await db.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await db.query("SET LOCAL statement_timeout='60s'");
    await db.query("SET LOCAL timezone='UTC'");
    const rows = (await db.query("SELECT c.table_name,c.column_name FROM information_schema.columns c JOIN information_schema.tables t USING(table_schema,table_name) WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.table_name <> '_prisma_migrations' ORDER BY c.table_name,c.ordinal_position")).rows;
    const current = Object.fromEntries(Object.entries(Object.groupBy(rows, r => r.table_name)).map(([table, cols]) => [table, cols.map(c => c.column_name)]));
    const inventory = baseline?.columns ?? current;
    const tables = {};
    for (const [table, cols] of Object.entries(inventory)) {
      if (!current[table] || !cols.every(c => current[table].includes(c))) throw Error("Pre-existing table/column missing");
      const projection = cols.map(ident).join(",");
      const statement = `SELECT count(*)::text AS count, encode(sha256(convert_to(COALESCE(string_agg(j, E'\\n' ORDER BY j), ''), 'UTF8')), 'hex') AS sha256 FROM (SELECT to_jsonb(t)::text AS j FROM (SELECT ${projection} FROM public.${ident(table)}) t) records`;
      tables[table] = (await db.query(statement)).rows[0];
    }
    const changedTables = baseline ? Object.keys(inventory).filter(t => tables[t].count !== baseline.tables[t].count || tables[t].sha256 !== baseline.tables[t].sha256) : [];
    const report = { timestamp: new Date().toISOString(), readOnly: true, target: { host: url.hostname, database: decodeURIComponent(url.pathname.slice(1)) }, columns: inventory, tables, changedTables, compared: Boolean(baseline), result: changedTables.length ? "FAIL" : "PASS", limitation: "Original fields only; validate intended new-column backfills, constraints and migration history separately. Includes users/roles/permissions/assignments and all business tables; excludes Prisma history. No raw row data exported." };
    await db.query("ROLLBACK");
    writeFileSync(output, JSON.stringify(report, null, 2), { flag: "wx", mode: 0o600 });
    console.log(JSON.stringify({ result: report.result, tables: Object.keys(tables).length, changedTables }));
    if (changedTables.length) process.exitCode = 1;
  } finally { await db.end(); }
}
main().catch(error => { console.error(JSON.stringify({ result: "BLOCKED", code: typeof error.code === "string" ? error.code : "PRESERVATION_CHECK_FAILED", action: "Check target, read permissions, baseline and a new private output path; no database write occurred." })); process.exitCode = 1; });
