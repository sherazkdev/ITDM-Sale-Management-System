#!/usr/bin/env node
/** Create isolated rehearsal DB if missing (Wave 6). Requires ADMIN_DATABASE_URL or DATABASE_URL to postgres db. */
import pg from "pg";

const adminUrl = process.env.ADMIN_DATABASE_URL;
const dbName = process.env.REHEARSAL_DB_NAME;
if (!adminUrl || !dbName || !/^itdms_deploy_rehearsal_[a-z0-9_]+$/.test(dbName)) throw new Error("Explicit admin URL and NEW itdms_deploy_rehearsal_* database required");
const endpoint = new URL(adminUrl);
if (!["127.0.0.1", "localhost"].includes(endpoint.hostname) || endpoint.port === "5433" || endpoint.pathname !== "/postgres") throw new Error("Rehearsal requires explicit local admin endpoint; personal port5433 forbidden");

const client = new pg.Client({ connectionString: adminUrl });
await client.connect();
const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
if (exists.rowCount === 0) {
  await client.query(`CREATE DATABASE "${dbName.replace(/"/g, "")}"`);
  console.log(JSON.stringify({ event: "rehearsal_db_created", dbName }));
} else {
  await client.end();
  throw new Error("Rehearsal database already exists; refusing automatic migration or seed of existing data");
}
await client.end();
