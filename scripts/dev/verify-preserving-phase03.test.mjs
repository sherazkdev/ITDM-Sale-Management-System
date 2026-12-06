import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pg from "pg";

test("schema-only phase03 preserves historical USD/PKR orders and validates explicit new types", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(`${url.hostname}:${url.port}${url.pathname}`, "127.0.0.1:55448/itdms_e2e_utf8");
  const db = new pg.Client({ connectionString: url.href });
  await db.connect();
  try {
    const dir = await db.query("SHOW data_directory");
    assert.equal(dir.rows[0].data_directory.replaceAll("\\", "/"), "D:/ITDM-Sale-Management-safe-integration/.reference/acceptance-20261204-pg");
    // Only connection-private TEMP tables; pg_temp-only search path excludes all public business tables.
    await db.query("SET search_path = pg_temp");
    await db.query('CREATE TEMP TABLE vendors (vendor_id bigint PRIMARY KEY); CREATE TEMP TABLE purchase_orders (purchase_order_id bigint PRIMARY KEY, currency varchar(3), total_amount numeric(18,2)); CREATE TEMP TABLE purchase_order_lines (purchase_order_line_id bigint PRIMARY KEY)');
    await db.query("INSERT INTO purchase_orders VALUES (1,'USD',0),(2,'USD',1999),(3,'USD',2000),(4,'PKR',200000)");
    const before = (await db.query("SELECT * FROM purchase_orders ORDER BY purchase_order_id")).rows;
    await db.query(readFileSync(new URL("../cloud/recovery/phase03-preserve-historical-orders.sql", import.meta.url), "utf8"));
    const after = (await db.query("SELECT purchase_order_id,currency,total_amount FROM purchase_orders ORDER BY purchase_order_id")).rows;
    assert.deepEqual(after, before);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM purchase_orders WHERE order_type IS NULL")).rows[0].n, 4);
    await db.query("INSERT INTO purchase_orders (purchase_order_id,currency,total_amount,order_type) VALUES (5,'PKR',200000,'LVO'),(6,'USD',1,'PO')");
    await assert.rejects(db.query("INSERT INTO purchase_orders(purchase_order_id,order_type) VALUES(7,'INVALID')"), { code: "23514" });
    await assert.rejects(db.query("UPDATE purchase_orders SET fx_rate_to_usd=0 WHERE purchase_order_id=5"), { code: "23514" });
    assert.equal((await db.query("SELECT count(*)::int AS n FROM purchase_orders")).rows[0].n, 6);
  } finally { await db.end(); } // PostgreSQL disposes only this connection's TEMP objects.
});
