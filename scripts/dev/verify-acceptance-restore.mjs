// Non-destructive rehearsal for the independently identified acceptance cluster only.
// Preserves the source, dump and newly created restore database. Never drops a database.
import pg from "pg";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.port !== "55448" || url.pathname !== "/itdms_e2e_utf8") throw Error("Unexpected source; refusing restore rehearsal");
const expectedDir = "D:/ITDM-Sale-Management-safe-integration/.reference/acceptance-20261204-pg";
const source = new pg.Client({connectionString: url.toString()});
const adminUrl = new URL(url); adminUrl.pathname = "/postgres";
const admin = new pg.Client({connectionString: adminUrl.toString()});
const target = `itdms_restore_acceptance_${Date.now()}`;
const output = resolve(".reference", target);
const env = {...process.env, PGHOST: "127.0.0.1", PGPORT: "55448", PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password)};
const ident = value => '"' + value.replaceAll('"', '""') + '"';
function run(command, args) {
  const result = spawnSync(command, args, {env, encoding: "utf8", maxBuffer: 4 * 1024 * 1024});
  if (result.status !== 0) throw Error(`${command} failed: ${result.stderr || result.error?.message}`);
}
let restored;
try {
  await source.connect(); await admin.connect();
  for (const client of [source, admin]) {
    const dir = (await client.query("SHOW data_directory")).rows[0].data_directory.replaceAll("\\", "/");
    if (dir !== expectedDir) throw Error("Unexpected server directory");
  }
  if ((await admin.query("SELECT 1 FROM pg_database WHERE datname=$1", [target])).rowCount) throw Error("Target already exists; refusing overwrite");
  mkdirSync(output); // Exclusive directory; existing evidence is never overwritten.
  await source.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const snapshot = (await source.query("SELECT pg_export_snapshot() AS id")).rows[0].id;
  const tables = (await source.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(r => r.tablename);
  const before = {};
  for (const table of tables) before[table] = (await source.query(`SELECT count(*)::text AS n FROM public.${ident(table)}`)).rows[0].n;
  const dump = resolve(output, "acceptance.dump");
  run("pg_dump", ["--format=custom", "--no-owner", "--no-acl", "--snapshot", snapshot, "--file", dump, "--dbname", "itdms_e2e_utf8"]);
  await source.query("COMMIT");
  await admin.query(`CREATE DATABASE ${ident(target)} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`);
  run("pg_restore", ["--exit-on-error", "--no-owner", "--no-acl", "--dbname", target, dump]);
  const restoredUrl = new URL(url); restoredUrl.pathname = `/${target}`;
  restored = new pg.Client({connectionString: restoredUrl.toString()}); await restored.connect();
  const after = {};
  for (const table of tables) after[table] = (await restored.query(`SELECT count(*)::text AS n FROM public.${ident(table)}`)).rows[0].n;
  const constraints = (await restored.query("SELECT count(*)::int AS n FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace AND NOT convalidated")).rows[0].n;
  const matched = JSON.stringify(before) === JSON.stringify(after);
  const evidence = {target, sourceDatabase: "itdms_e2e_utf8", directoryVerified: expectedDir, tableCount: tables.length, countsMatched: matched, unvalidatedForeignKeys: constraints, before, after, storageRestore: "NOT RUN - database-only rehearsal", sourceModified: false};
  writeFileSync(resolve(output,"evidence.json"), JSON.stringify(evidence,null,2));
  console.log(JSON.stringify({target, tableCount: tables.length, countsMatched: matched, unvalidatedForeignKeys: constraints, evidence: resolve(output,"evidence.json")}));
  if (!matched || constraints !== 0) throw Error("Restore verification failed");
} finally {
  await source.end().catch(()=>{}); await admin.end().catch(()=>{}); await restored?.end().catch(()=>{});
}
