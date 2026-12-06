# Environment recovery audit - 2026-12-05

## Resolved checkpoint

After operator startup, PostgreSQL55448, API3040 and web3041 verified reachable; SHOW data_directory confirms original `.reference/acceptance-20261204-pg`, database itdms_e2e_utf8 and UTF8. No replacement cluster needed. No services restarted by agent. Prior blocked observations below are historical.

Backup/restore audit corrections are implemented: backup explicit endpoint guards, exclusive lock, no default pruning, archive failure fatal; restore refuses existing database and never drops/terminates it; package rejects existing output and excludes private/acceptance directories; startup derives database host/port. Safe custom-format snapshot dump restored to NEW `itdms_restore_acceptance_1796441129936`,35 table counts match,0 unvalidated FKs. All source/target/dump data retained. Host backup with one synthetic storage file produced SQL/gzip/manifest/tar successfully. See `.reference/restore-final.log`, `.reference/itdms_restore_acceptance_1796441129936/evidence.json`, `.reference/backup-final.log`.

PowerShell startup parser and Node syntax checks pass. Unsigned-script execution policy remains respected. Packaged install/start, scheduled backup execution, actual attachment reconciliation and production recovery remain unverified. No personal5433 access or existing volume changes.

## Read-only findings

The agent filesystem contains `D:\ITDM-Sale-Management-safe-integration\.reference\acceptance-20261204-pg`. Literal Test-Path is True. The spelling `D:\ITDM-Sale-Management-safe-integration.reference\acceptance-20261204-pg` is False. The user reports only acceptance-storage under .reference. These observations conflict; do not assume the user has the same filesystem view. A Join-Path based read-only verification was requested. No data directory was created, relocated, reset or deleted in this audit.

The repository, .reference and cluster paths are ordinary directories, not reported junctions/symlinks. PG_VERSION=17; postmaster.opts identifies this exact directory and port55448. pg.stdout.log records original initialization on55448. The test helper sets persistent:true and only initializes if PG_VERSION is absent; its code does not delete the persistent cluster at shutdown. No evidence of cleanup or relocation found in the inspected configuration. Search of both authorized project trees found this cluster and its per-database PG_VERSION files, and no matching *.dump / itdms-db-*.sql / itdms-db-*.sql.gz backups. This is not proof that no differently named backup exists elsewhere.

pg_ctl status: no server running. Recorded postmaster PID7852 was not running. PostgreSQL17.12 pg_controldata reads the cluster: control/catalog versions match17, state `in production`, checkpoint WAL000000010000000000000005 exists. This state means the cluster was not recorded as cleanly shut down; it does NOT identify this disposable cluster as business production. Normal crash recovery may be required. File presence/control readability is not proof of zero data loss or database integrity. Do not remove PID/WAL files or use pg_resetwal.

Docker: only running ITDMS container observed is itdms-local-personal, postgres:17-alpine, localhost5433 ->5432, volume itdms-local-personal_pgdata. Other ITDMS volume itdm-sale-management_itdms_pg_data exists but is not verified as acceptance. Inspected metadata only; no connections, dumps, writes, mounts or modifications to either database/volume. Unrelated resources were not inspected beyond Docker name listing.

Actual .env, apps/api/.env and apps/web/.env absent in agent workspace; prior acceptance used process environment. API dist-acceptance exists. Build2 artifact ID8ettXCmwRlqJyiPq6TWoT exists. Clean Prisma client generation now PASS (previous DLL-lock gate closed), API compilation PASS, new test-file Web typecheck PASS. Evidence: .reference/recovery-prisma-generate.log, recovery-api-build.log, gap-tests-typecheck.log. No services started.

## Recovery decision and next step

BLOCKED until operator and agent agree on the same literal cluster path. First run the requested Join-Path/Test-Path listing. If the directory is present in the operator view, start only existing postgres.exe with -D pointing to that exact directory, -p55448 -h127.0.0.1; no initdb. Stop on startup error and preserve files. Then independently verify SHOW data_directory, UTF8 encoding, itdms_e2e_utf8, migrations, stored fixture IDs and API connection before acceptance writes or API/web startup.

If confirmed unavailable in the operator environment, proposed replacement is a NEW dedicated PostgreSQL17 instance on55448 with distinct persistent storage, e.g. D:\ITDMS-Acceptance-20261205\postgres and an explicitly new disposable database. It must not reuse either existing Docker volume or5433. Creation/initialization requires explicit approval; no replacement commands have been executed. Tests' safety allowlist must be updated only after the new target is independently verified.

## Windows deployment / backup audit

- PostgreSQL pg_dump, pg_restore and psql17.12 now available at C:\Tools\PostgreSQL17\pgsql\bin. Version checks PASS; actual backup/restore BLOCKED pending recovered source and approval of a new empty restore target.
- preflight-check.ps1 execution BLOCKED by unsigned-script execution policy. No bypass or policy change performed. Static review continued.
- restore-rehearsal.mjs FAIL for non-destructive recovery use: terminates target sessions and DROP DATABASE before CREATE; defaults admin URL to5433 and container independently; verification hardcodes5433. Do not run under current authorization.
- backup-itdms.mjs needs explicit verified targeting: Docker fallback selects container independently of DATABASE_URL host/port. Retention prunes older files, contrary to current no-delete restriction if pointed at existing backups. Storage archive failure can still produce backup_complete, so database-only success is not full recovery acceptance. Do not run against personal container or existing backup folders.
- assemble-offline-package.ps1 readiness FAIL until reviewed: robocopy /MIR can delete destination content and exclusions omit .reference (which now contains test database/private artifacts). No package assembly executed.
- start-itdms-production.ps1 waits on hardcoded5433 rather than deriving target from DATABASE_URL. Do not use it to restore acceptance. No Task Scheduler registration, service start/stop or production changes.
- Restore integrity, attachment reconciliation, offline install/start, backup scheduling/retention authority and generated-document visual fidelity remain BLOCKED/unverified.
