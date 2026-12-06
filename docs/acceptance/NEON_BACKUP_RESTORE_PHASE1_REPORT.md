# Neon Backup and Restore Phase 1 Report — December 6, 2026

**Overall Phase 1 Status: PASS**

## 1. Environment

- **Authorized Workspace:** `D:\ITDM-Sale-Management-safe-integration` (`D:\ITDM-Sale-Management` untouched)
- **Git Branch:** `fix/live-schema-copy-2026-12-06` (HEAD `5db1ce3`)
- **Existing Changes Preserved:** All tracked uncommitted modifications and untracked recovery/acceptance files remain intact; no `git reset`, `clean`, pull, merge, or branch switch was performed.
- **PostgreSQL 18 Portable Tools (`D:\ITDM-Tools\PostgreSQL18\pgsql\bin\`):**
  - `pg_dump (PostgreSQL) 18.7`
  - `pg_restore (PostgreSQL) 18.7`
  - `psql (PostgreSQL) 18.7`
- **Neon Rehearsal Identity Verified (Read-Only):**
  - **Project:** `itdms-client-demo` (`tiny-union-92747402`)
  - **Rehearsal Branch:** `itdms-migration-rehearsal-20261206` (`br-lively-frost-ao8drjj7`)
  - **Direct Host:** `ep-small-cherry-ao4fusyg.c-2.ap-southeast-1.aws.neon.tech` (port `5432`, non-pooler, distinct from protected production `ep-dawn-glitter-aowid50s.c-2.ap-southeast-1.aws.neon.tech`)
  - **Database:** `itdms_demo` (`10 MB` / `10,977,280` bytes; `D:` free space `14.66 GB`)
  - **TLS:** `sslmode=require`, `channel_binding=require`
  - **Server Version:** `PostgreSQL 18.7 (3190d2f) on aarch64-unknown-linux-gnu`
  - **Baseline Schema State:** `33` public tables, `14` applied Prisma migrations, `0` incomplete migrations

## 2. Backup

- **Status:** `PASS`
- **Backup Path:** `D:\ITDM-Backups\Neon-Rehearsal\phase1-20261206-163457\itdms_demo-rehearsal-br-lively-frost-ao8drjj7.dump`
- **Backup Size:** `143,946` bytes (custom-format archive)
- **SHA-256 Checksum:** `1EC617EDE827AD64D08D4A4E4B51F97D3BA63D85D8E1358F5D080F1B34714446`
- **Backup Creation Time:** `2026-12-06T16:35:26.1225074+05:00` to `2026-12-06T16:35:39.2891409+05:00` (`13.17s`)
- **Tool & PostgreSQL Version:** `pg_dump (PostgreSQL) 18.7` (`--format=custom --no-owner --no-privileges`)
- **Archive Verification:** `pg_restore --list` exited `0` (`357` lines; includes `_prisma_migrations` and all business tables).

## 3. Restore

- **Status:** `PASS`
- **Scratch Instance & Database Identity:**
  - Fresh isolated PostgreSQL 18.7 cluster initialized via `initdb.exe` at `D:\ITDM-Backups\Neon-Rehearsal\phase1-20261206-163457\pg18-scratch-data`
  - Temporary local listener on `127.0.0.1:55450` (verified unused port; stopped cleanly after verification)
  - Target database: `itdms_scratch_restore`
- **Restore Command Exit Status:** `0` (`pg_restore --exit-on-error --no-owner --no-privileges --dbname itdms_scratch_restore`, duration `1.04s`)
- **Data Integrity & Fingerprint Verification:**
  - `node scripts/cloud/snapshot-migration-preservation.mjs --baseline data-before.json --out data-after-restore.json`: **`PASS`** (`32` business tables compared, `changedTables: []`, exit `0`).
  - `node scripts/cloud/inspect-migration-readiness.mjs`: `migrations` array (`21` entries, `14` applied / `0` incomplete) and `unvalidatedConstraints` (`1`) are identical between rehearsal source (`metadata-before.json`) and restored scratch database (`metadata-after-restore.json`).
  - **RBAC / Full Admin Fingerprints (Identical Source vs. Restored):**
    - `roles`: `4` (`243a1fd590001b68daad6a89ba4fb2b1`)
    - `permissions`: `33` (`96891b362df984701a1a840a2c0fabc1`)
    - `role_permissions`: `120` (`c7bb4376279bca90bb8d13aa3ff55f69`)
    - `user_roles`: `2` (`d8ce012140e880b0c046b3fe2cdc329c`)
  - **Key Restored Row Counts:** `vendors=2`, `contracts=2`, `purchase_orders=2`, `purchase_order_lines=2`, `invoices=2`, `invoice_payments=1`, `assets=3`, `asset_categories=1`, `asset_transactions=4`, `asset_movement_documents=4`, `asset_movement_document_lines=4`, `employees=4`, `users=1`, `financial_years=1`, `budget_allocations=1`, `budget_transactions=2`, `maintenance_records=1`, `software_licenses=1`, `non_asset_stock_items=1`, `notification_events=2`, `audit_logs=83`, `sessions=34`, `login_attempts=36`, `stored_documents=0`, `document_links=0`.
- **Attachment & External Storage Limitations:**
  - `pg_dump` backs up PostgreSQL database rows and metadata only; external uploaded files stored on disk/object storage are not included in a database dump.
  - In this rehearsal database, `stored_documents=0` and `document_links=0`.
  - The separate missing official Excel issuance/return templates (`HTTP 404`) remain an external provisioning blocker outside this phase.

## 4. Safety

- **Production Untouched:** No connection or query was executed against production (`br-twilight-violet-ao3oemiq` / `ep-dawn-glitter-aowid50s`).
- **Existing Local Services Preserved:** No existing PostgreSQL, Node, Docker, or Windows services were stopped or modified.
- **Full Admin Permissions Unchanged:** Verified identical RBAC digests before backup and after restore.
- **No Migrations Executed:** Zero Prisma migrations were run; the 7 pending migrations remain untouched.
- **No Push, Merge, or Deployment:** Local Git state was preserved; no code was pushed or deployed.
- **Secrets Not Exposed:** `D:\ITDM-Secrets\neon-rehearsal.env` was parsed in memory only; no connection strings, passwords, or tokens were printed or written to reports/logs.

## 5. Remaining Work

- **Phase 1 Prerequisite:** Complete (`PASS`).
- **Seven-Migration Neon Rehearsal Readiness:** **READY** (verified PostgreSQL 18.7 backup, SHA-256 checksum, and independent scratch restore all passed).
- **Next Step Requiring Approval:** Explicit operator authorization to execute the 7-migration recovery sequence (`first 2 migrations -> schema-only Phase 03 preservation SQL -> remaining 4 migrations`) on the isolated Neon rehearsal branch `br-lively-frost-ao8drjj7` (`itdms-migration-rehearsal-20261206`).

---

## Roman Urdu Summary

Phase 1 (PostgreSQL 18 backup aur independent restore verification) **PASS** ho gaya hai:
- Authorized workspace `D:\ITDM-Sale-Management-safe-integration` (`fix/live-schema-copy-2026-12-06`) aur saari uncommitted changes bilkul mehfooz hain.
- PostgreSQL 18.7 portable tools (`pg_dump`, `pg_restore`, `psql`) verify ho gaye hain aur sirf isolated Neon rehearsal branch `itdms-migration-rehearsal-20261206` (`itdms_demo`, 14 applied migrations) par read-only preflight aur backup kiya gaya hai.
- Backup (`143,946` bytes, SHA-256 `1EC617EDE827AD64D08D4A4E4B51F97D3BA63D85D8E1358F5D080F1B34714446`) ban kar `pg_restore --list` se verify ho gaya hai.
- Fresh isolated PostgreSQL 18.7 scratch database (`itdms_scratch_restore`) mein restore `exit 0` ke saath complete hua, aur sab 32 business tables, 21 migration metadata entries, aur Full Admin RBAC fingerprints source ke bilkul barabar (`PASS`, 0 changed tables) nikle.
- Production database, existing services, aur 7 pending migrations ko bilkul touch nahi kiya gaya. Ab 7-migration rehearsal run karne ke liye alag explicit approval darkar hai.
