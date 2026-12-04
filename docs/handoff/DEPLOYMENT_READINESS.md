# ITDMS — Deployment Readiness (Windows, offline)

**Verdict: NOT PRODUCTION READY until the three on-site checks below pass on the client PC.**
The code, migrations and scripts are complete and tested on the developer workstation. Nothing has been installed
on client hardware, and backup/restore has not been executed, because this workstation has no `pg_dump`/`pg_restore`.

## What is ready

| Item | State | Evidence |
|---|---|---|
| Database migrations (5 new, additive only: no drops, no cascades, category tables kept) | Ready | Applied cleanly to fresh `itdms_test` / `itdms_e2e`; schema-vs-migration diff shows no drift from this release |
| API build (`npm run build --workspace=@itdms/api`) | Ready | build + eslint clean |
| Web production build (`next build`, `outputFileTracingRoot` pinned to the repo) | Ready | build OK, includes `/maintenance/schedules*` |
| Reminder scheduler (expiry + quarterly maintenance) | Ready | Runs inside the API, on by default when `NODE_ENV=production` |
| Pre-migration backup in `build-production.ps1 -RunMigrations` | Script ready, **not executed** | PowerShell 5.1 parse check; aborts migration if the backup fails |
| Hosted auto-deploy prevention | Ready | `netlify.toml` ignore command (fail-closed), `render.yaml autoDeploy: false` |
| Secrets in logs | Fixed | Cookie / Set-Cookie / Authorization redacted (DEF-013) |

## On-site checks required before go-live (in this order)

1. **Install PostgreSQL 17 client tools** on the server PC (`pg_dump`, `pg_restore`, `psql` on PATH).
2. **Back up the current database** (if upgrading):
   `node scripts/backup-itdms.mjs` — confirm the dump file exists and is not empty.
3. **Restore rehearsal** into a scratch database: `node scripts/restore-rehearsal.mjs` (see
   `docs/deployment/WINDOWS_BACKUP_RESTORE_RUNBOOK.md`). Do not restore over the live database.
4. **Official templates**: copy the client's `Issuance.xlsx` and `Return.xlsx` into `storage/client-templates/`
   (not shipped in the ZIP). Official movement downloads fail without them.
5. **Build and migrate**: `scripts/windows/build-production.ps1 -RunMigrations` (takes its own backup first).
6. **Start**: `scripts/windows/start-itdms-production.ps1`, then run `scripts/windows/production-smoke.ps1`.
7. **Scheduler check**: about 30 seconds after start, the API log shows the scheduled-jobs run; a quarterly
   schedule due within its lead window produces a notification.
8. **Client walkthrough** of the changed screens (list in `RELEASE_NOTES.md`), signed off by the client.

## New / changed configuration

| Variable | Default | Meaning |
|---|---|---|
| `ITDMS_SCHEDULED_JOBS` | on in production, off elsewhere | `0` disables the in-process reminder scheduler |
| `ITDMS_SCHEDULED_JOBS_INTERVAL_MINUTES` | `360` (5–1440) | How often reminders are scanned |
| `ITDMS_ORG_TIMEZONE` | `Asia/Karachi` | Calendar used for "today" in due/overdue rules |
| `ITDMS_API_RATE_LIMIT_MAX` | ignored in production | Only honoured for loopback + `itdms_test*`/`itdms_e2e*` databases (test use) |

No existing variable was renamed or removed. `.env` files are **not** part of the delivery; use the
`.env.example` files as the template.

## Rollback

Every migration in this release is additive. To roll back the application, restore the pre-migration backup
taken in step 2 / step 5 and start the previous release. Do not hand-edit tables.
