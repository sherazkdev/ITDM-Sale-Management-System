# Neon Seven-Migration Rehearsal Report — December 6, 2026

**Overall Phase 2 Rehearsal Status: PASS**

## 1. Target & Preflight Summary

- **Authorized Workspace:** `D:\ITDM-Sale-Management-safe-integration` on branch `fix/live-schema-copy-2026-12-06` (`5db1ce3`, uncommitted changes preserved).
- **Target Neon Rehearsal Branch:** `itdms-migration-rehearsal-20261206` (`br-lively-frost-ao8drjj7`) in project `tiny-union-92747402`.
- **Direct Host & Database:** `ep-small-cherry-ao4fusyg.c-2.ap-southeast-1.aws.neon.tech` (`itdms_demo`, PostgreSQL `18.7`, TLS `require` + `channel_binding=require`).
- **Production Status:** `br-twilight-violet-ao3oemiq` (`ep-dawn-glitter-aowid50s...`) strictly untouched.
- **Phase 1 Backup Verified Before Execution:** `D:\ITDM-Backups\Neon-Rehearsal\phase1-20261206-163457\itdms_demo-rehearsal-br-lively-frost-ao8drjj7.dump` (`143,946` bytes), SHA-256 `1EC617EDE827AD64D08D4A4E4B51F97D3BA63D85D8E1358F5D080F1B34714446` matched, independent PG18 scratch restore verified (`PASS`).
- **Unvalidated Constraint Clarification:** `metadata-before.json` reported `unvalidatedConstraints: 0` (integer `0`, confirmed by `pg_constraint WHERE NOT convalidated` returning `0` rows).

## 2. Executed Migration Sequence

Bounded timeouts (`lock_timeout=5000`, `statement_timeout=120000`) were used for the manual steps:

1. **`20261130160000_employee_management_fields`:** Applied via `psql --single-transaction` (`UPDATE 4`), verified `0` `official_phone`/`official_email` mismatches, then marked applied via `prisma migrate resolve --applied`.
2. **`20261203100000_phase02_assets_category_optional_disposition`:** Applied via `psql --single-transaction`, verified `3` asset category links retained, then marked applied via `prisma migrate resolve --applied`.
3. **`20261203110000_phase03_po_classification_header` (Schema-Only Exception):** Executed reviewed [phase03-preserve-historical-orders.sql](file:///D:/ITDM-Sale-Management-safe-integration/scripts/cloud/recovery/phase03-preserve-historical-orders.sql) instead of the obsolete USD backfill. Verified `purchase_orders` count `2`, both with `order_type IS NULL` and `usd_equivalent_amount IS NULL`, and `sum(total_amount) = 3970.00`, then marked applied via `prisma migrate resolve --applied`.
4. **Pre-Deploy Gate:** Confirmed `17` applied / `0` incomplete migrations in `_prisma_migrations`.
5. **Remaining 4 Migrations via `prisma migrate deploy`:**
   - `20261203120000_phase04_contract_currency`
   - `20261203130000_phase05_quarterly_maintenance_schedules`
   - `20261204090000_search_indexes`
   - `20261204091000_order_delivery_fields`

## 3. Post-Migration Verification Evidence

| Check | Result | Observed Evidence |
|---|---|---|
| `prisma migrate status` | **PASS** | `21 migrations found in prisma/migrations`; `Database schema is up to date!` |
| `_prisma_migrations` SQL | **PASS** | `applied = 21`, `unfinished = 0` (`verify-seven-migrations.sql`) |
| `inspect-migration-readiness.mjs` | **PASS** | `18` `APPLIED`, `3` pre-existing LF/CRLF `CHECKSUM_MISMATCH` on first 3 baseline migrations, `0` unvalidated constraints, `pg_trgm` `1.6` installed |
| `snapshot-migration-preservation.mjs` | **PASS** | `32` business tables compared against `data-before.json`; `changedTables: []` |
| `verify-seven-migrations.sql` | **PASS** | `employee_contact_backfill_mismatches = 0`, `unexpectedly_classified_historical_orders = 0`, `contract_currency_backfill_mismatches = 0`, `invalid_order_currencies = 0`, `unvalidated_constraints = 0`, `pg_trgm = 1.6`, `new_maintenance_schedules = 0` |
| RBAC / Full Admin Fingerprints | **PASS** | Exact match before vs. after: `roles=4` (`243a1fd590001b68daad6a89ba4fb2b1`), `permissions=33` (`96891b362df984701a1a840a2c0fabc1`), `role_permissions=120` (`c7bb4376279bca90bb8d13aa3ff55f69`), `user_roles=2` (`d8ce012140e880b0c046b3fe2cdc329c`) |
| Prisma Client Read Queries | **PASS** | `vendors=2`, `pos=2` (`poNullTypes=2`, `poSumTotal=3970`), `contracts=2` (`[null, "USD"]`), `invoices=2` (`invoiceSum=3970`), `schedules=0`, `employees=4`, `assets=3` |

**Evidence Artifacts (Outside Git):** `D:\ITDM-Backups\Neon-Rehearsal\phase1-20261206-163457\metadata-after-migrations.json` and `data-after-migrations.json`.

## 4. Safety & Exclusions

- Production (`br-twilight-violet-ao3oemiq`) was never accessed or modified.
- No Git push, merge, deployment, reset, reseed, or sample data creation was performed.
- No secrets were printed or committed.
- **Next Step:** Production migration window and execution require separate explicit operator authorization (including fresh pre-migration production backup at the maintenance cut point).

---

## Roman Urdu Summary

Phase 2 (Seven-Migration Neon Rehearsal) isolated rehearsal branch `itdms-migration-rehearsal-20261206` (`br-lively-frost-ao8drjj7`) par **PASS** ho gaya hai:
- Pehle 2 migrations (`employee_management_fields` aur `phase02_assets_category_optional_disposition`) transaction protection ke saath apply aur verify huin.
- Phase 03 ke liye dangerous historical USD backfill ki bajaye schema-only preservation SQL chalaya gaya, jis se dono purane USD purchase orders (`total = 3970.00`) `order_type = NULL` aur `usd_equivalent_amount = NULL` par bilkul mehfooz rahe.
- `17` applied confirm karne ke baad baqi 4 migrations `prisma migrate deploy` se clean apply huin (`21` applied, `0` unfinished, `Database schema is up to date!`).
- Sab `32` business tables (`changedTables: []`), Full Admin RBAC fingerprints, `pg_trgm 1.6`, aur Prisma Client read queries **PASS** hain. Production branch ko bilkul touch nahi kiya gaya.
