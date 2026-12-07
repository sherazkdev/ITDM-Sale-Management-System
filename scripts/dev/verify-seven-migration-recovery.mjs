// Synthetic local rehearsal ONLY. Cannot connect to Neon or mutate an existing database.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { PrismaClient } from "@prisma/client";

const root = process.cwd();
const url = new URL(process.env.DATABASE_URL ?? "");
assert.equal(`${url.hostname}:${url.port}${url.pathname}`, "127.0.0.1:55448/itdms_e2e_utf8");
const names = readdirSync(join(root, "apps/api/prisma/migrations"), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
assert.equal(names.length, 21);
assert.equal(names[13], "20261113153000_prompt25_notification_recipient");
assert.equal(names[14], "20261130160000_employee_management_fields");
const stamp = Date.now();
const baselineName = `itdms_migration14_${stamp}`;
const targetName = `itdms_migration21_${stamp}`;
const recoveryName = `itdms_migration_recovery_${stamp}`;
const output = resolve(".reference", `seven-migrations-${stamp}`);
const adminUrl = new URL(url); adminUrl.pathname = "/postgres";
const admin = new pg.Client({ connectionString: adminUrl.href });
const connections = [];
const ident = name => '"' + name.replaceAll('"', '""') + '"';
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const dbUrl = name => { const result = new URL(url); result.pathname = `/${name}`; return result.href; };
const sql = name => readFileSync(join(root, "apps/api/prisma/migrations", name, "migration.sql"), "utf8");
const childEnv = name => ({ ...process.env, DATABASE_URL: dbUrl(name), PGHOST: url.hostname, PGPORT: url.port, PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: name });
function run(command, args, database, label) {
  const result = spawnSync(command, args, { cwd: root, env: childEnv(database), encoding: "utf8", windowsHide: true });
  writeFileSync(join(output, `${label}.log`), `${result.stdout ?? ""}\n${result.stderr ?? ""}`);
  assert.equal(result.status, 0, `${label} failed; inspect the local log`);
}
function prisma(args, database, label, schema = join(root, "apps/api/prisma/schema.prisma")) {
  run(process.execPath, [join(root, "node_modules/prisma/build/index.js"), "migrate", ...args, "--schema", schema], database, label);
}
async function fresh(name) {
  assert.match(name, /^itdms_migration(?:14|21|_recovery)_\d+$/);
  assert.equal((await admin.query("SELECT 1 FROM pg_database WHERE datname=$1", [name])).rowCount, 0);
  await admin.query(`CREATE DATABASE ${ident(name)} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`);
  const db = new pg.Client({ connectionString: dbUrl(name) }); await db.connect(); connections.push(db); return db;
}
async function columns(db) {
  const rows = (await db.query("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND table_name <> '_prisma_migrations' ORDER BY table_name,ordinal_position")).rows;
  return Object.groupBy(rows, r => r.table_name);
}
async function fingerprint(db, inventory) {
  const result = {};
  for (const [table, cols] of Object.entries(inventory)) {
    const selected = cols.map(c => ident(c.column_name)).join(",");
    const rows = (await db.query(`SELECT to_jsonb(t)::text AS row FROM (SELECT ${selected} FROM public.${ident(table)}) t ORDER BY to_jsonb(t)::text`)).rows;
    result[table] = { count: rows.length, sha256: hash(rows.map(r => r.row).join("\n")) };
  }
  return result;
}
async function history(db, expected) {
  const rows = (await db.query('SELECT migration_name,checksum,finished_at,rolled_back_at FROM "_prisma_migrations" ORDER BY migration_name')).rows;
  assert.deepEqual(rows.map(r => r.migration_name), names.slice(0, expected));
  for (const r of rows) {
    assert.ok(r.finished_at && !r.rolled_back_at);
    assert.equal(r.checksum, hash(readFileSync(join(root, "apps/api/prisma/migrations", r.migration_name, "migration.sql"))));
  }
}

let prismaClient;
try {
  await admin.connect();
  assert.equal((await admin.query("SHOW data_directory")).rows[0].data_directory.replaceAll("\\", "/"), "D:/ITDM-Sale-Management-safe-integration/.reference/acceptance-20261204-pg");
  mkdirSync(output);
  const baselineSchemaDir = join(output, "baseline-schema"); mkdirSync(baselineSchemaDir);
  const migrationDir = join(baselineSchemaDir, "migrations"); mkdirSync(migrationDir);
  copyFileSync(join(root, "apps/api/prisma/schema.prisma"), join(baselineSchemaDir, "schema.prisma"));
  copyFileSync(join(root, "apps/api/prisma/migrations/migration_lock.toml"), join(migrationDir, "migration_lock.toml"));
  for (const name of names.slice(0, 14)) { mkdirSync(join(migrationDir, name)); copyFileSync(join(root, "apps/api/prisma/migrations", name, "migration.sql"), join(migrationDir, name, "migration.sql")); }
  const baseline = await fresh(baselineName);
  prisma(["deploy"], baselineName, "baseline14", join(baselineSchemaDir, "schema.prisma"));
  await history(baseline, 14);
  await baseline.query(`
    INSERT INTO vendors(vendor_name) VALUES ('Synthetic migration vendor');
    INSERT INTO employees(employee_number,full_name,contact_number,email) VALUES ('MIG-1','Synthetic employee','03001234567','fixture@example.test'),('MIG-2','Nullable contact fixture',NULL,NULL);
    INSERT INTO users(username,password_hash,display_name,updated_at) VALUES ('migration-fixture','not-a-login-hash','Synthetic Full Admin',now());
    INSERT INTO roles(role_key,display_name,is_system) VALUES ('full_admin_fixture','Full Admin',true);
    INSERT INTO permissions(permission_key) VALUES ('vendors.read'),('invoices.read'),('financial.corrections');
    INSERT INTO user_roles SELECT 1,role_id FROM roles WHERE role_key='full_admin_fixture';
    INSERT INTO role_permissions SELECT r.role_id,p.permission_id FROM roles r CROSS JOIN permissions p WHERE r.role_key='full_admin_fixture';
    INSERT INTO contracts(contract_number,vendor_id,start_date,expiry_date,contract_value) VALUES ('USD',1,'2026-01-01','2027-01-01',50000),('PKR',1,'2026-01-01','2027-01-01',200000),('MIXED',1,'2026-01-01','2027-01-01',100),('UNLINKED',1,'2026-01-01','2027-01-01',100);
    INSERT INTO purchase_orders(po_number,vendor_id,contract_id,po_date,total_amount,currency,status) VALUES
      ('USD-ZERO',1,1,'2026-01-01',0,'USD','APPROVED'),('USD-LOW',1,1,'2026-01-01',1999,'USD','APPROVED'),
      ('USD-BOUNDARY',1,1,'2026-01-01',2000,'USD','APPROVED'),('USD-LARGE',1,1,'2026-01-01',20630.50,'USD','APPROVED'),
      ('PKR-LVO-STRUCTURE',1,2,'2026-01-01',200000,'PKR','APPROVED'),('MIX-USD',1,3,'2026-01-01',1,'USD','APPROVED'),('MIX-PKR',1,3,'2026-01-01',1,'PKR','APPROVED');
    INSERT INTO purchase_order_lines(purchase_order_id,line_number,description,line_type,quantity,unit_price,line_subtotal) VALUES (5,1,'Synthetic line','ASSET',2,100000,200000);
    INSERT INTO financial_years(year_name,start_date,end_date,status) VALUES ('Synthetic 2026','2026-01-01','2026-12-31','OPEN');
    INSERT INTO budget_allocations(financial_year_id,budget_category,allocated_amount,currency) VALUES (1,'Synthetic',1000,'USD');
    INSERT INTO invoices(invoice_number,purchase_order_id,invoice_date,invoice_amount,payment_status,currency,posted_at,budget_id,commitment_exchange_rate_to_usd,commitment_amount_usd) VALUES ('SYN-INV',5,'2026-01-01',200000,'PARTIALLY_PAID','PKR',now(),1,0.0036,720);
    INSERT INTO invoice_payments(invoice_id,amount,paid_at,idempotency_key,currency,exchange_rate_to_usd,amount_usd,budget_id) VALUES (1,10000,now(),'synthetic-payment','PKR',0.0036,36,1);
    INSERT INTO budget_transactions(budget_id,purchase_order_id,invoice_id,transaction_type,amount,transaction_date,currency,amount_usd_reporting,exchange_rate_to_usd,invoice_payment_id) VALUES (1,5,1,'UTILIZATION',36,'2026-01-01','PKR',36,0.0036,1);
    INSERT INTO asset_categories(category_name) VALUES ('Preserved legacy category');
    INSERT INTO assets(asset_code,asset_name,category_id,purchase_order_id,asset_status) VALUES ('SYN-ASSET','Synthetic asset',1,5,'IN_STOCK');
    INSERT INTO asset_transactions(asset_id,employee_id,transaction_type,transaction_date,processed_by_user_id) VALUES (1,1,'issue',now(),1),(1,1,'return',now(),1);
    INSERT INTO non_asset_stock_items(stock_code,item_name,category_id,quantity_on_hand,quantity_available,unit_of_measure,stock_received_date,updated_at) VALUES ('SYN-STOCK','Synthetic cable',1,10.75,10.75,'FEET','2026-01-01',now());
    INSERT INTO maintenance_records(asset_id,contract_id,vendor_id,maintenance_type,request_date,cost,status) VALUES (1,2,1,'Synthetic repair','2026-01-01',50,'COMPLETED');
  `);
  const inventory = await columns(baseline);
  const before = await fingerprint(baseline, inventory);
  const dump = join(output, "baseline14.dump");
  run("pg_dump", ["--format=custom", "--no-owner", "--no-acl", "--file", dump], baselineName, "dump");
  run("pg_restore", ["--list", dump], baselineName, "archive-list");
  const target = await fresh(targetName);
  run("pg_restore", ["--exit-on-error", "--no-owner", "--no-acl", "--dbname", targetName, dump], targetName, "restore-target");
  assert.deepEqual(await fingerprint(target, inventory), before); await history(target, 14);
  for (const name of names.slice(14, 16)) {
    await target.query("BEGIN");
    try { await target.query(sql(name)); await target.query("COMMIT"); } catch (e) { await target.query("ROLLBACK"); throw e; }
    prisma(["resolve", "--applied", name], targetName, `resolve-${name}`);
  }
  await target.query(readFileSync(join(root, "scripts/cloud/recovery/phase03-preserve-historical-orders.sql"), "utf8"));
  prisma(["resolve", "--applied", names[16]], targetName, "resolve-preserving-phase03");
  prisma(["deploy"], targetName, "remaining-four"); await history(target, 21);
  prisma(["status"], targetName, "final-status");
  assert.deepEqual(await fingerprint(target, inventory), before, "A pre-existing field or record changed");
  assert.equal((await target.query("SELECT count(*)::int AS n FROM purchase_orders WHERE order_type IS NULL AND usd_equivalent_amount IS NULL")).rows[0].n, 7);
  assert.deepEqual((await target.query("SELECT contract_number,trim(currency) AS currency FROM contracts ORDER BY contract_id")).rows.map(r => r.currency), ["USD", "PKR", null, null]);
  assert.equal((await target.query("SELECT count(*)::int AS n FROM employees WHERE official_phone IS DISTINCT FROM contact_number OR official_email IS DISTINCT FROM email")).rows[0].n, 0);
  assert.equal((await target.query("SELECT count(*)::int AS n FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated")).rows[0].n, 0);
  prismaClient = new PrismaClient({ datasources: { db: { url: dbUrl(targetName) } } });
  await prismaClient.vendor.findMany();
  await prismaClient.purchaseOrder.findMany({ include: { vendor: true } });
  await prismaClient.purchaseOrder.findMany({ where: { orderType: "LVO" }, include: { vendor: true } });
  await prismaClient.contract.findMany({ include: { vendor: true } });
  await prismaClient.invoice.findMany({ include: { purchaseOrder: true } });
  await prismaClient.maintenanceSchedule.findMany();
  // Exercise transaction rollback without touching pre-existing fields.
  await target.query("BEGIN");
  await target.query("ALTER TABLE vendors ADD COLUMN rehearsal_abort text");
  await assert.rejects(target.query("SELECT 1/0"), { code: "22012" }); await target.query("ROLLBACK");
  assert.equal((await target.query("SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='vendors' AND column_name='rehearsal_abort'")).rowCount, 0);
  const recovered = await fresh(recoveryName);
  run("pg_restore", ["--exit-on-error", "--no-owner", "--no-acl", "--dbname", recoveryName, dump], recoveryName, "restore-recovery");
  assert.deepEqual(await fingerprint(recovered, inventory), before); await history(recovered, 14);
  assert.deepEqual(await fingerprint(baseline, inventory), before, "Baseline changed unexpectedly");
  const evidence = { result: "PASS", scope: "Synthetic local PostgreSQL17 14-to21 rehearsal, NOT Neon production copy", baselineName, targetName, recoveryName, pendingMigrations: names.slice(14), checks: { originalTableFieldFingerprintsPreserved: Object.keys(inventory).length, rolesUsersPermissionsAssignmentsUnchanged: true, historicalOrdersKeptUnclassified: 7, employeeContactBackfillVerified: true, contractSingleMixedUnlinkedCurrencyVerified: true, prismaHistory21ChecksumsMatch: true, affectedPrismaQueriesPassed: 6, failedTransactionRolledBack: true, backupRestoredTwiceWithMatchingContents: true }, dumpSha256: hash(readFileSync(dump)), before, after: await fingerprint(target, inventory), productionBackupVerified: false };
  writeFileSync(join(output, "evidence.json"), JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify({ result: "PASS", evidence: join(output, "evidence.json"), checks: evidence.checks }));
} catch (error) {
  console.error(JSON.stringify({ result: "FAIL", message: error.message, evidenceDirectory: output })); process.exitCode = 1;
} finally {
  await prismaClient?.$disconnect();
  for (const db of connections) await db.end().catch(() => {});
  await admin.end().catch(() => {});
  // All three new databases and evidence are retained. No DROP, reset or cleanup of existing data.
}
