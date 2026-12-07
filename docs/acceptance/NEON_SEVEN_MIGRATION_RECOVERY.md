# Neon: seven-migration recovery gates - December 6, 2026

**Production execution is NOT authorized. No Neon branch, production backup, migration, reset, permission change or deployment was performed by the agent.** Operator confirms `itdms_demo` has14 successful migrations through `20261113153000_prompt25_notification_recipient`. The operator has now created and authorized rehearsal on `itdms-migration-rehearsal-20261206`, reporting database `itdms_demo` with14 applied migrations. Branch identity/access are now independently **PASS** through read-only Neon SQL and verified TLS. Backup restoration remains **BLOCKED** by PostgreSQL18 server/client compatibility. This report supersedes the previous unknown-pending-list statement and conditional older-migration warnings.

## Latest secure read-only verification: PASS; backup gate BLOCKED

Operator supplied the approved external configuration `D:\ITDM-Secrets\neon-rehearsal.env`. It was parsed in memory; its credential was not printed, copied into Git or passed in command arguments. Only the exact approved rehearsal hostname/database was allowed. The production host was excluded before connecting.

Actual read-only Neon query results (not merely operator labels): project `tiny-union-92747402`, branch `br-lively-frost-ao8drjj7`, endpoint `ep-small-cherry-ao4fusyg`, database `itdms_demo`. These match the approved rehearsal identity and differ from production branch `br-twilight-violet-ao3oemiq` / endpoint `ep-dawn-glitter-aowid50s`. TLS certificate verification succeeded; transaction_read_only was `on`. PostgreSQL server version is **18.7**. All14 expected history records completed successfully;33 public tables including migration history were present.

Initial raw-byte checksum mismatches on the first three migrations were reconciled read-only: each exactly matches the committed Git blob/LF bytes; the other11 match local CRLF bytes. There is no SQL-content difference in these14 files. Preserve the stored checksums and record this newline provenance; do not rewrite history/checksums or blindly treat a future mismatch as whitespace. Evidence: ignored `.reference/neon-rehearsal-readonly-identity.json` and `.reference/neon-rehearsal-checksum-comparison.json`.

**STOP: backup tooling is incompatible.** Available `pg_dump`/`pg_restore` are17.12, while the source is18.7; no18 tools were found on PATH or the checked standard PostgreSQL18 locations. PostgreSQL17 pg_dump cannot dump a newer-major server. No dump, restore target creation, migration, role change or production connection was attempted. Source: [PostgreSQL17 pg_dump compatibility](https://www.postgresql.org/docs/17/app-pgdump.html).

| Gate | Latest actual |
|---|---|
| Secure configuration points only to rehearsal; production excluded | PASS |
| SQL-reported project/branch/endpoint identity and verified TLS | PASS |
|14 completed migration names; checksum differences reconciled as LF/CRLF only | PASS |
| Compatible backup client and independent restore verification | BLOCKED: PostgreSQL18 tools and a suitable restore target are required |
| Full data/financial/Full Admin baseline comparison | NOT RUN beyond migration metadata; backup gate stopped work |
| Seven migrations /21-history / Prisma and recovery verification on Neon | NOT RUN |

Exact next prerequisite: provision an approved PostgreSQL18 client bundle outside Git and identify its absolute bin directory, plus a new PostgreSQL18-compatible disposable restore target (or approve its creation in the rehearsal-only environment). No credential should be sent in chat. Existing PostgreSQL17 acceptance data/services must remain untouched. Official template404 remains separate. Prior synthetic PostgreSQL17 rehearsal evidence is not a verified backup of this PostgreSQL18 Neon branch.

## Historical attempt: BLOCKED before configuration was supplied

The operator authorizes the documented sequence on the isolated named branch only, after identity and backup/restore gates. Discovery in this execution found:

- No available Neon connector/control-plane tool.
- No relevant DATABASE_URL/direct/rehearsal URL, Neon project/branch IDs/API key or PostgreSQL service configuration in the inspected process/user/machine environment variables. Only variable presence/names were inspected; no credentials printed.
- No dedicated Neon/rehearsal configuration in the inspected authorized project locations (`deploy/free-tier`, `.reference`, candidate API/Neon env files). Existing local synthetic rehearsal evidence is not branch identity/access evidence.

Missing prerequisites: confirmed Neon project ID, rehearsal branch ID, production parent branch ID, rehearsal direct endpoint and distinct production endpoint; securely provisioned branch-only access visible to this execution. Branch name/database name/count supplied in chat do not independently prove the connection target. Provide non-secret identifiers and the approved secure configuration location only; never send credentials in chat. A separately opened terminal's variables have not appeared in this execution's environment.

| Gate | Current result |
|---|---|
| Exact control-plane branch/endpoint identity and exclusion of production | BLOCKED |
| Secure rehearsal connection availability | BLOCKED |
| Independent rehearsal backup/restore and pre-migration preservation baseline | NOT RUN; dependent on identity/access |
| Seven migrations,21-history verification, data/Full Admin preservation, Prisma queries and recovery checks on Neon | NOT RUN |

Stopped as instructed before any database connection or migration. **Zero Neon migrations executed; no production or role/permission changes; no push/deploy.** Prior synthetic local rehearsal PASS remains valid only for that scope. The official Excel template404 remains separate. The runbook below remains the approved method, not evidence it ran on Neon.

## Exact reconciliation

The seven pending migrations, in order, are:

| Step | Migration | Controlled execution / data effects |
|---|---|---|
| 1 | `20261130160000_employee_management_fields` | Execute original SQL in one transaction; verify copied official contact/email equal legacy fields, CNIC initiallyNULL, original fields unchanged; then record applied. |
| 2 | `20261203100000_phase02_assets_category_optional_disposition` | Execute original SQL in one transaction; category links retained, NOT NULL relaxed, new disposition table empty; then record applied. |
| 3 | `20261203110000_phase03_po_classification_header` | Execute reviewed **schema-only preservation SQL**, not the original UPDATE; verify all DDL/checks/index and historical NULL types, then record original migration as manually applied with documented exception. |
| 4 | `20261203120000_phase04_contract_currency` | Normal deploy: new currency from one unambiguous linked PO currency; mixed/no-PO contracts stayNULL. No existing amounts/currencies rewritten. |
| 5 | `20261203130000_phase05_quarterly_maintenance_schedules` | Normal deploy: new schedule table and nullable links, unique/check/FK constraints; existing maintenance fields preserved. |
| 6 | `20261204090000_search_indexes` | Normal deploy: pg_trgm extension and GIN indexes; confirm extension privileges, available resources and maintenance-window locking. Depends on steps1/3. |
| 7 | `20261204091000_order_delivery_fields` | Normal deploy: two nullable fields, no backfill. |

The older financial-correction/role migrations are **already applied**. Never replay them, seed users/roles or change Full Admin grants. None of these seven migrations contains a role/permission update. Preserve complete `users`, `roles`, `permissions`, `user_roles` and `role_permissions` fingerprints; also verify effective Full Admin access after migration without editing its account.

Phase03's original SQL would classify every existing USD order by the obsolete2000 threshold, including zero-value orders. A final compensating migration is unsafe because original intent cannot be reconstructed. Do not modify the historical file/checksum. Use `scripts/cloud/recovery/phase03-preserve-historical-orders.sql` as an audited manual-application exception. With the confirmed baseline, `order_type` does not yet exist; preservation means retaining every existing field and leaving new type/USD-equivalent fieldsNULL, **not inventing a historical PO/LVO mapping**. If columns are already present from manual changes, STOP: this procedure no longer applies. Historical orders remain accessible through the historical-review filter; do not mistake an empty explicitly typed PO/LVO listing for deleted records.

## Local evidence completed in this execution

One complete synthetic PostgreSQL17 rehearsal **PASS** (`.reference/seven-migration-rehearsal.log`; detailed `.reference/seven-migrations-1796549393436/evidence.json`):

- Built a fresh14-migration baseline with the actual Prisma CLI; created only synthetic historical fixtures.
- Dumped it, restored into a new target, then executed the exact seven-step sequence above, including actual Prisma resolve/deploy/status commands.
- Verified all21 original migration checksums and completed history rows.
- Compared **32 tables' original fields**, including users, Full Admin fixture/grants/assignments, finance/payments/budget ledger, category links, stock and asset movement history: identical contents/counts.
- Seven historical USD/PKR orders remained unclassified; zero/1999/2000/20630.50 USD cases were not auto-reclassified. Verified employee contact backfill; single-currency USD/PKR contracts and mixed/unlinkedNULL outcomes.
- Six actual Prisma reads passed: vendor, PO, LVO, contract, invoice-with-PO and maintenance schedules.
- Injected a transaction failure: its schema change rolled back. Restored the pre-migration dump a second time into a third fresh database and verified14-migration history and identical original contents.

Local databases retained: `itdms_migration14_1796549393436`, `itdms_migration21_1796549393436`, `itdms_migration_recovery_1796549393436`. Existing acceptance database/services and personal Docker were untouched. These are **synthetic local databases, not a Neon production clone**. The previous connection-private phase03 test also remains PASS.

New read-only `snapshot-migration-preservation.mjs` checks original-column content hashes/counts without exporting customer rows. Positive before/after checks PASS across32 tables. Negative control with an intentionally changed role digest correctly returnedFAIL/exit1 for `roles`; no database role was changed. Evidence `preservation-before.json`, `preservation-after.json`, `negative-control-result.json` in that same ignored directory.

The exact post-migration SQL checklist also executed successfully against the synthetic migrated target:21 applied/0 unfinished, all six mismatch/count gates zero and pg_trgm present (`post-checks.json`). No production-copy test is included in these PASS results. Original migration files/checksums were not edited; git whitespace check PASS. Existing broader UI/browser evidence was not rerun.

## A. Read-only preflight - operator can gather evidence now

1. In the owner's Neon Console, record the **project ID, actual production branch ID/name, direct endpoint host, database `itdms_demo`, PostgreSQL major version and available recovery history**. Match the endpoint used by Render without printing its password. Do not assume the branch called main/default is production.
2. Reconfirm the14 completed migration names/checksums, no failed/in-progress rows and no manually added pending columns/indexes/constraints. Check table/sequence ownership, extensions, storage size and permissions needed for CREATE/ALTER/pg_trgm. No `ALTER ROLE` or grants as part of this plan.
3. Review existing PO currency values (including blanks/non-three-letter codes), ambiguous contract currency groups and orphan/invalid constraints. These are read-only checks; questionable data is a STOP condition, not authorization to repair it.
4. Identify backup owner, secure storage location, attachment storage location, retention, RPO/RTO and a **known compatible application build for the14-migration recovery baseline**. The currently deployed21-schema application is not compatible with that baseline.
5. Keep connection secrets in approved secret storage or private environment variables. No credentials in chat, Git, CLI arguments, transcripts or screenshots. Evidence contains schema metadata/hashes and remains outside Git.

Using securely supplied `$env:DATABASE_URL` for the confirmed target and a new restricted `$evidenceDir` outside Git:

```powershell
Set-Location 'D:\ITDM-Sale-Management-safe-integration'
node scripts/cloud/inspect-migration-readiness.mjs > (Join-Path $evidenceDir 'metadata-before.json')
if ($LASTEXITCODE -ne 0) { throw 'Stop: metadata inspection failed' }
node scripts/cloud/snapshot-migration-preservation.mjs --out (Join-Path $evidenceDir 'data-before.json')
if ($LASTEXITCODE -ne 0) { throw 'Stop: preservation baseline failed' }
npx --no-install prisma migrate status --schema apps/api/prisma/schema.prisma
```

Prisma status can exit nonzero because seven migrations are pending. Retain its result; do not automatically proceed. Snapshot output is create-only. Inspect the non-secret target identity in every report. For exact production-to-clone content comparisons, use a consistent cut point: record parent branch/LSN/time and avoid comparing changing production rows to an older clone. A separately approved brief write pause may be needed; **none was performed here**. Full exact pre/post migration fingerprints must be taken on the quiet clone before any test logins/jobs.

## B. Isolated Neon clone - separate creation approval required

**Creating a branch is a mutation, not a read-only preflight operation.** Operator must explicitly authorize it first. No branch is requested/created automatically by these scripts.

After approval: Neon Console > confirmed project > Branches > New branch. Select the **verified production parent**, name the child e.g. `itdms-migration-rehearsal-20261206`, choose **Current data** (or an explicitly recorded point-in-time), not schema-only. Record new branch ID, parent ID, creation time/LSN and direct endpoint. Do not change the default branch, reset/restore the parent, or attach production Render/Netlify to this clone. Branch copies include schema and data; branch changes are isolated from the parent. [Neon branch instructions](https://neon.com/docs/manage/branches).

Store the clone's own direct connection secret securely; do not assume credentials match the parent. Protect production-data copies with restricted access and retention. Leave expiration/deletion to a separately approved cleanup policy. No clone application scheduler, notifications, integrations or writes beyond the approved rehearsal sequence. Run sectionA on the clone: exactly14 applied, seven pending, expected business counts, preserved Full Admin rows/permissions and documented source identity. Do not infer correct cloning from database name alone: clones can also be called `itdms_demo`.

## C. Backup and independent restore gate - before migrating the clone

Choose a **direct**, not pooled, connection for migrations and pg_dump/restore. [Neon connection guidance](https://neon.com/docs/connect/connection-pooling). Verify pg_dump major version compatibility with the actual server; local17 success does not establish the Neon version.

In a dedicated private terminal, obtain the approved target's URL from secret storage. Set `$expectedHost` to the non-secret direct endpoint independently recorded from the Console and `$env:DATABASE_URL` securely. Verify it before setting libpq variables:

```powershell
$targetUri = [Uri]$env:DATABASE_URL
if ($targetUri.Host -ne $expectedHost -or $targetUri.Host -match '-pooler\.') { throw 'Wrong or pooled endpoint' }
if ($targetUri.AbsolutePath.Trim('/') -ne 'itdms_demo') { throw 'Wrong database' }
$parts = $targetUri.UserInfo.Split(':', 2)
if ($parts.Count -ne 2) { throw 'Use the approved authenticated direct connection' }
$env:PGHOST = $targetUri.Host
$env:PGPORT = if ($targetUri.Port -gt 0) { [string]$targetUri.Port } else { '5432' }
$env:PGDATABASE = 'itdms_demo'
$env:PGUSER = [Uri]::UnescapeDataString($parts[0])
$env:PGPASSWORD = [Uri]::UnescapeDataString($parts[1])
$sslMatch = [regex]::Match($targetUri.Query, '(?:^\?|&)sslmode=([^&]+)')
$approvedSslMode = [Uri]::UnescapeDataString($sslMatch.Groups[1].Value)
if ($approvedSslMode -notin @('require','verify-ca','verify-full')) { throw 'Confirm approved TLS settings before connecting' }
$env:PGSSLMODE = $approvedSslMode
$bindingMatch = [regex]::Match($targetUri.Query, '(?:^\?|&)channel_binding=([^&]+)')
if ($bindingMatch.Success) { $env:PGCHANNELBINDING = [Uri]::UnescapeDataString($bindingMatch.Groups[1].Value) }
```

Retain any stronger TLS/certificate/channel-binding settings required by the approved connection; do not downgrade them. Never print `$targetUri`, `$parts` or secret environment variables. On the clone, separately verify `$expectedHost` **differs from production** before any mutation.

With `$backupPath` a new restricted path outside Git and no application/job writes on the clone:

```powershell
if (Test-Path -LiteralPath $backupPath) { throw 'Do not overwrite an existing backup' }
pg_dump --format=custom --no-owner --no-privileges --file $backupPath
if ($LASTEXITCODE -ne 0) { throw 'Backup failed' }
pg_restore --list $backupPath > (Join-Path $evidenceDir 'backup-list.txt')
if ($LASTEXITCODE -ne 0) { throw 'Archive cannot be read' }
Get-FileHash -LiteralPath $backupPath -Algorithm SHA256
```

The archive intentionally excludes database ownership/ACL commands. Record infrastructure owners/grants separately; do not confuse those with application Full Admin records, which are included and must remain byte-equivalent. Store the dump securely off the application host. A branch alone is not an independently verified restore. Before proceeding, authorize a **new empty recovery target**, verify its identity/emptiness, then set PG variables to that recovery target (never the production database or populated rehearsal clone):

```powershell
pg_restore --exit-on-error --no-owner --no-privileges --dbname $env:PGDATABASE $backupPath
if ($LASTEXITCODE -ne 0) { throw 'Restore failed; preserve target and inspect' }
```

No `--clean`, no overwrite, no existing-volume deletion. Run read-only metadata + preservation snapshot against the restored target with `--baseline` pointing to the clone's quiet pre-migration snapshot. Verify14 checksums, every original table's count/hash, users/grants/assignments, constraints and required database-owner access. Independently capture actual uploaded files and verify their stored size/hash plus safe restored access. Official controlled templates are external provisioning, not reconstructed from the DB. A production-source backup/clone-and-restore gate remains **BLOCKED** until these steps actually pass and backup/recovery duration is recorded.

## D. Exact rehearsal migration commands - isolated clone approval required

Do not run this block on production now. Switch **both** Prisma `DATABASE_URL` and PG variables back to the verified quiet rehearsal clone; repeat endpoint/database checks. Freeze release inputs and record SQL/source hashes. Require baseline14 history, verified backup/restore, original pending objects absent and pg_trgm privileges. Every command must succeed before the next.

```powershell
$env:PGOPTIONS = '-c lock_timeout=5000 -c statement_timeout=120000'

psql -X --set ON_ERROR_STOP=1 --single-transaction --file apps/api/prisma/migrations/20261130160000_employee_management_fields/migration.sql
if ($LASTEXITCODE -ne 0) { throw 'Employee migration failed; stop' }
# Verify new contact copies/checks and original fields before recording success.
npx --no-install prisma migrate resolve --applied 20261130160000_employee_management_fields --schema apps/api/prisma/schema.prisma
if ($LASTEXITCODE -ne 0) { throw 'Employee history recording failed; stop' }

psql -X --set ON_ERROR_STOP=1 --single-transaction --file apps/api/prisma/migrations/20261203100000_phase02_assets_category_optional_disposition/migration.sql
if ($LASTEXITCODE -ne 0) { throw 'Category/history migration failed; stop' }
# Verify retained category links, nullable fields and new history table before recording success.
npx --no-install prisma migrate resolve --applied 20261203100000_phase02_assets_category_optional_disposition --schema apps/api/prisma/schema.prisma
if ($LASTEXITCODE -ne 0) { throw 'Category/history recording failed; stop' }

psql -X --set ON_ERROR_STOP=1 --file scripts/cloud/recovery/phase03-preserve-historical-orders.sql
if ($LASTEXITCODE -ne 0) { throw 'Preserving phase03 failed; stop' }
# Verify all phase03 DDL, unchanged original fields, and new order_type/usd_equivalent_amount allNULL.
# Explicit reviewed exception: omit only superseded historical USD backfill, preserve original checksum.
npx --no-install prisma migrate resolve --applied 20261203110000_phase03_po_classification_header --schema apps/api/prisma/schema.prisma
if ($LASTEXITCODE -ne 0) { throw 'Phase03 history recording failed; stop' }

# Verify17 completed migrations, with exactly the last four pending, before this call.
npx --no-install prisma migrate deploy --schema apps/api/prisma/schema.prisma
if ($LASTEXITCODE -ne 0) { throw 'Remaining migrations failed; stop and preserve evidence' }

node scripts/cloud/inspect-migration-readiness.mjs > (Join-Path $evidenceDir 'metadata-after.json')
if ($LASTEXITCODE -ne 0) { throw 'Post-migration metadata failed' }
node scripts/cloud/snapshot-migration-preservation.mjs --out (Join-Path $evidenceDir 'data-after.json') --baseline (Join-Path $evidenceDir 'data-before.json')
if ($LASTEXITCODE -ne 0) { throw 'Original data changed; do not release' }
psql -X --set ON_ERROR_STOP=1 --file scripts/cloud/recovery/verify-seven-migrations.sql
if ($LASTEXITCODE -ne 0) { throw 'Post-migration queries failed' }
npx --no-install prisma migrate status --schema apps/api/prisma/schema.prisma
if ($LASTEXITCODE -ne 0) { throw 'Migration status is not clean' }
```

Read the post-check outputs:21 applied/0 unfinished, zero contact/currency/type mismatches, zero unvalidated constraints, pg_trgm installed, no unexpected schedules. `psql` success alone does not assert these values. Exact original-field hashes must match before running an API that creates sessions/audit records. PGOPTIONS bounds the psql steps; do not assume it controls Prisma engine sessions or that the final four files run as one transaction. Measure their index locks/duration on the clone.

Then use a separately configured isolated API against the clone (no production service changes) to verify all five failing list/detail/filter endpoints, historical-review orders, maintenance reads and Full Admin/unauthorized permissions. Preserve real copied rows; do not run fixture cleanup/reset. Any write-capable functional tests require identified synthetic rows and separate authorization. Record build IDs, request statuses and safe request references only.

## E. Production execution gate - later, explicit authorization only

Required evidence: clone identity/source cut-point, successful production-source dump restoration and attachment recovery, exact seven-migration rehearsal, unchanged original data/Full Admin fingerprints, clean history/checksums, measured locks/durations, API/RBAC checks, recovery owner and compatible recovery application build.

Only then propose the specific production maintenance window and obtain approval for **SQL, manual migration-history reconciliation, traffic/background-job quiescence and any service changes**. At that window take a fresh production backup/snapshot at a documented cut point (the older rehearsal snapshot is insufficient), verify all writers including auth/jobs are quiescent, capture a fresh pre-migration fingerprint, and independently recheck the production endpoint and14/7 state. Run the same tested sequence inD; stop at the first failure. Compare data/roles before resuming any writes, then execute authenticated read-only live smoke tests. No push/redeploy is implied by migration approval.

## F. Rollback/recovery procedure

1. On any failure, hold the approved maintenance state. Preserve the failed target, Prisma history, SQL logs, backup hashes and original data. Do not repeat ADD COLUMN SQL, mark failed work applied, delete indexes/columns, reset, reseed or overwrite production.
2. A psql transaction failure rolls back that step. If DDL committed but `resolve` failed, physical schema and history differ: inspect/reconcile with approval; do not rerun the DDL. Failure during normal deploy may leave partial objects; inspect exact state.
3. Prefer a reviewed forward repair only if original data is intact and the repair was rehearsed. Otherwise authorize a **new recovery target** from the verified pre-change backup or approved recorded Neon recovery point; restore and compare original fingerprints/14-history/attachments there. Preserve the failed branch for diagnosis. Do not reset the production branch in place. Recovery-point availability depends on the actual plan/history window; it has not been verified here.
4. A restored14-migration database protects data but will reproduce the current missing-column errors under deployed commit450ac460. Validate the known compatible14-schema application, or successfully reapply the preserving migration sequence to the recovery target before considering cutover.
5. Cutover of API database connection/storage and any deployment/restart requires **separate explicit operator approval**. Validate identity, roles, financial totals, histories, attachment hashes and read-only endpoints before reopening writes. Retain the old target and recovery evidence; no automatic deletion.
6. If writes resumed after migration, the pre-change snapshot omits those writes. Preserve/diff the post-change data and obtain a reconciliation/RPO decision; never silently switch back and lose transactions. Do not claim zero data loss without that evidence.

## Separate Excel blocker

The acceptance API's official Issuance/Return downloads still have documented404 responses because configured template files are missing. No migration creates/provisions these workbooks. Operator template provisioning/configuration and permission checks, followed by targeted download tests, remain independent of Neon recovery; no restart or workbook replacement was performed here.

**Current decision: local preservation rehearsal PASS; Neon clone/recovery verification BLOCKED; production migration NOT AUTHORIZED.** Next operator action is to review the read-only identity/recovery preflight and explicitly approve creation/use of the identified isolated Neon clone and a fresh restore-test target. No credentials should be sent in chat.
