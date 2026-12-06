# Live recovery and release checklist - December 6, 2026

## Updated operator evidence:14 applied, seven pending

The operator has now confirmed14 successful Neon migrations through `20261113153000_prompt25_notification_recipient`; the exact seven remaining migrations are reconciled in [NEON_SEVEN_MIGRATION_RECOVERY.md](NEON_SEVEN_MIGRATION_RECOVERY.md). That document is the current execution/rollback checklist and supersedes the generic conditional sequence below. It includes the two predecessor migrations before phase03, preservation checks, clone approval boundaries and restore steps. Older finance/RBAC migrations are already applied and must not be replayed. No verified production backup or approved Neon clone exists. Full synthetic local14-to21 rehearsal passed, including32 original-table fingerprints,6 Prisma reads and2 verified restores; this is not production-copy evidence.


**Production recovery BLOCKED pending metadata, backup verification and operator approval. No production commands below have been executed by the agent.** UI improvements do not repair missing database columns. Current Render commit `450ac46082864982612c7d4b4608a8457fda9cc6` is operator-verified; GitHub compare reports identical files to local `5db1ce3` before this work.

## 1. Next exact action: read-only inventory

Use a trusted checkout matching the deployed release plus the reviewed inspection script. In a private operator terminal, securely supply the intended Neon **direct** database URL through `DATABASE_URL`; do not paste it into chat, scripts, command history or logs. Do not substitute personal Docker5433 or acceptance55448. Create a new restricted evidence directory **outside Git**, set its path as `$evidenceDir`, then:

```powershell
Set-Location 'D:\ITDM-Sale-Management-safe-integration'
if (-not $env:DATABASE_URL) { throw 'Securely supply the confirmed Neon database URL first' }
node scripts/cloud/inspect-migration-readiness.mjs > (Join-Path $evidenceDir 'migration-before.json')
if ($LASTEXITCODE -ne 0) { throw 'Inspection failed; stop' }
npx --no-install prisma migrate status --schema apps/api/prisma/schema.prisma
```

The inspector uses a PostgreSQL **READ ONLY** transaction, a timeout, migration checksums and metadata only; it prints no credentials/customer rows. It includes role/permission/assignment digests for pre/post preservation. Prisma status may return nonzero for pending migrations: record the result, do not treat it as permission to deploy. The operator reports exactly seven pending names; direct inspection of the private Neon checksums/physical schema still requires operator evidence. Local control run: all21 migrations APPLIED with matching checksums; that says nothing about Neon. Schema-only phase03 also passed one PostgreSQL regression using connection-private TEMP tables with pg_temp-only search_path: USD0/1999/2000 and PKR200000 historical rows remained unchanged and unclassified, explicit new types were accepted, invalid type/FX rejected. Evidence: `.reference/live-phase03-preservation.log`. This is not a restore rehearsal of production data.

Stop for any failed/in-progress migration, missing history, unknown migration, checksum mismatch, manually added object or partial deployment. Do not `resolve` an error away, baseline existing tables blindly, edit applied migration files, run `db push`, reset, seed or use destructive restore. Reconcile actual columns/indexes/constraints against each SQL file first.

## 2. Review the complete ordered inventory

All21 repository migrations are inspected; the read-only report identifies which are truly pending. Missing columns establish drift, not a complete migration-history list.

| Ordered migration | Review / possible conflict |
|---|---|
| 20261031073919_init_itdms_core | Initial tables/FKs/unique identifiers. Never replay/baseline blindly on populated schema. |
| 20261031075059_vendor_is_active | Adds active flag/default. Existing column conflicts if manually patched. |
| 20261031084710_notification_read_at | Nullable notification read timestamp. |
| 20261031144500_document_links_po_valid_until | Document relationships and PO validity; verify existing objects/FKs. |
| 20261103104500_phase02_query_indexes | Query indexes; non-concurrent build can block writes. |
| 20261103143000_wave1_non_asset_stock | New stock table, unique code/category FK; do not recreate existing table. |
| 20261103160000_wave2_financial_rules | **STOP if pending:** backfills invoice currency, defaults unmatched currency to USD, payment FX=1/amountUSD=amount, then NOT NULL. Requires historical finance review, particularly non-USD rows/orphans. Do not invent FX. |
| 20261103170000_wave3_non_asset_inventory | Receipt date backfilled from created_at UTC; confirm legacy meaning before NOT NULL. |
| 20261108120000_d09_non_asset_movements | Movement tables/quantities/FKs; unrelated to handoff D-09 invoice policy. |
| 20261108180000_d10_asset_custody_department | Custody department fields/relationships; preserve prior transactions. |
| 20261108213000_phase7_user_profile_theme | User profile/theme additions; preserve accounts. |
| 20261108220000_phase8_departments_dynamic_rbac | **STOP if pending:** department name mapping/hash-derived codes, role metadata and grants. Inspect duplicate/hash conflicts and obtain specific review; current roles/Full Admin must remain unchanged. |
| 20261108233000_admin_only_financial_corrections | **STOP if pending:** removes a grant from it_admin_proposed, creates/grants admin. Blanket deploy would violate the instruction to preserve roles. Requires a separately reviewed preservation plan. |
| 20261113153000_prompt25_notification_recipient | Nullable recipient FK/index; inspect orphan constraints/legacy visibility. |
| 20261130160000_employee_management_fields | New optional fields; copies legacy contact/email; sync checks + nullable unique CNIC. Partially applied fields/duplicates/mismatches must be reconciled. |
| 20261203100000_phase02_assets_category_optional_disposition | Relaxes category NOT NULL, adds append-only disposition table/FKs; existing links kept. |
| 20261203110000_phase03_po_classification_header | **Confirmed missing schema via logs.** Adds supplier_code/order_type/header/UOM fields, checks/index. **Unsafe historical backfill:** classifies ALL existing USD orders by2000, including zero totals. Use preservation procedure below; do not run blindly. |
| 20261203120000_phase04_contract_currency | **Confirmed missing currency via logs.** Backfills only contracts with one distinct linked PO currency, leaves mixed/unlinked NULL. Review invalid/blank currencies and required locks; no FX inferred. |
| 20261203130000_phase05_quarterly_maintenance_schedules | **Confirmed missing table via scheduler logs.** New schedules; nullable record links, RESTRICT FKs, unique(schedule,due_date), parent/interval/status checks. With genuinely new nullable columns no historical duplicates; partial schema requires duplicate/orphan checks. |
| 20261204090000_search_indexes | pg_trgm extension availability/privileges required; ordinary GIN index creation can block writes. Dependencies: employee fields and phase03 supplier/header columns. |
| 20261204091000_order_delivery_fields | Nullable delivery_period/incoterms, no backfill. Existing manual columns cause conflict. |

## 3. Verified backup and rehearsal gates

Before **any** production write, operator must confirm maintenance window/write quiescence, exact Neon project/branch/database, secure backup destination, matching PostgreSQL client major version and approved recovery owner. Capture a provider recovery point/branch if available **only with separate creation approval**, plus a custom-format logical backup. In the operator's private terminal, derive PG environment variables from the securely supplied URL without printing them (do not put a password in command arguments). With `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, `PGSSLMODE` securely set and `$backupPath` a **new** restricted file outside Git:

```powershell
if (Test-Path -LiteralPath $backupPath) { throw 'Backup destination already exists' }
pg_dump --format=custom --no-owner --no-privileges --file $backupPath
if ($LASTEXITCODE -ne 0) { throw 'Backup failed; no migration permitted' }
pg_restore --list $backupPath > (Join-Path $evidenceDir 'backup-contents.txt')
if ($LASTEXITCODE -ne 0) { throw 'Backup archive is unreadable' }
Get-FileHash -LiteralPath $backupPath -Algorithm SHA256
```

Successful dump/list/hash alone does **not** verify recovery. Restore into a separately approved, newly created disposable target with no `--clean`, compare row counts/financial totals/roles/history and download attachment hashes. Record the target identity and successful verification before production approval. Uploaded attachments must be captured independently from the **actual** runtime storage, not a guessed local folder; the blueprint's `/tmp/itdms-storage` is not durable storage evidence. Preserve official external templates. Previous local35-table/10-attachment recovery evidence remains valid only for that local rehearsal, not this Neon backup.

## 4. Conditional phase03 preservation procedure - approval required

**Do not execute yet.** Prerequisites: verified backup + restore, maintenance window, all earlier migrations applied/reconciled, phase03 genuinely pending, every column/index/constraint it adds absent, no unresolved older finance/RBAC migrations. Review `scripts/cloud/recovery/phase03-preserve-historical-orders.sql`: same phase03 DDL/checks/indexes, transaction + bounded locks, intentionally omits the superseded UPDATE. Existing order types stay NULL until separately verified mapping; the UI exposes historical-review records. No USD threshold decision is being requested again.

After explicit operator approval, with secure PG connection environment still pointing to the confirmed production target:

```powershell
psql -X --set ON_ERROR_STOP=1 --file scripts/cloud/recovery/phase03-preserve-historical-orders.sql
if ($LASTEXITCODE -ne 0) { throw 'Stop; inspect failure without deleting or retrying blindly' }
```

Verify schema equivalence against phase03 (11 PO header/type/FX columns, one vendor column, one line column, two checks and one index), unchanged row counts/amounts/historical NULL types, and unchanged role digests. Only after that verification and explicit approval to reconcile Prisma history:

```powershell
npx --no-install prisma migrate resolve --applied 20261203110000_phase03_po_classification_header --schema apps/api/prisma/schema.prisma
if ($LASTEXITCODE -ne 0) { throw 'History reconciliation failed; stop' }
```

This is an auditable **manually applied migration exception**, not permission to mark unapplied SQL complete. Preserve both SQL hashes and the omission rationale with the release record. Original migration/checksum remains unchanged. If phase03 is already recorded applied or partly applied, this procedure is inapplicable: prepare a specific forward repair after inspecting metadata.

Only when the **entire remaining pending list** is reviewed/approved and contains no unresolved historical/RBAC side effects:

```powershell
npx --no-install prisma migrate deploy --schema apps/api/prisma/schema.prisma
if ($LASTEXITCODE -ne 0) { throw 'Migration failed; halt release and inspect' }
node scripts/cloud/inspect-migration-readiness.mjs > (Join-Path $evidenceDir 'migration-after.json')
npx --no-install prisma migrate status --schema apps/api/prisma/schema.prisma
```

Do not run `prisma migrate deploy` before phase03 preservation: a later migration cannot undo misclassification reliably. Normal Prisma PostgreSQL migrations are not assumed collectively atomic. On failure preserve logs/state and stop; restore to a new recovery target and switch only with separate approval. Do not overwrite live data or delete newly added columns.

## 5. Post-migration and release verification

- Compare before/after role, permission and assignment digests; Full Admin and existing accounts must be unchanged. Verify approved new constraints, zero orphans, exact currency/amount/history preservation and extension/index state.
- Operator-authenticated GETs for Vendors, PO, LVO, Contracts, Invoices: HTTP200, valid arrays/pagination, actual records or true empty lists; capture safe request IDs only. Correlate an LVO request independently. Read-only paging/filter/detail/refresh/linked PO searches; no production fixture creation.
- Confirm scheduler no longer logs missing-table errors. Do not introduce catch-up semantics or seed schedules.
- Verify actual employee API count/filter/permissions and issued-asset holder references; inspect license stored status vs expiry independently. Charts alone are not evidence of financial rows. No blind data repair.
- Deploy local UI/error-message changes only after separate review/commit/push/deploy authorization; record both deployed SHAs and repeat five-list/error/retry and RBAC checks. Database-only recovery may restore current endpoints without a new frontend deploy; do not claim either is live until retested.
- Local export blocker: operator must configure the running API's official Issuance/Return template paths to the original approved workbooks, then restart **only with approval**, or explicitly approve provisioning the missing configured files outside Git. No automatic service change was made. Preserve prior API5 export evidence; current404 is a new environment regression.
- Remaining separate gates: Windows isolated installation/reboot, real scheduled backups, Microsoft Excel desktop layout, client UAT, confidentiality disposition and outstanding client decisions.
