# ITDMS — Security Review and Known Issues (this release)

Scope: every endpoint, page and script changed in Phases 01–12, plus the delivery package itself.

## Controls verified

| Control | Result | Evidence |
|---|---|---|
| Every new API route requires a session and a named permission (server-side) | Pass | `phase08-new-endpoints-rbac.test.ts`: anonymous → 401; read-only → 403 on mutations; IT Staff → 403 on finance summary and job runner |
| Finance data hidden without finance permission | Pass | PO search omits `totalAmount`, `usdEquivalentAmount` and budget figures for IT Staff (test above); contract financials need `contracts.read` + `invoices.read` |
| Job runner endpoints disabled in production | Pass | `runJobWith` returns 403 when `NODE_ENV=production`; the in-process scheduler is the only production path |
| Rate limiting stays on in production | Pass | Production limits are fixed constants; any override is honoured only for loopback **and** `itdms_test*`/`itdms_e2e*` databases (fail-closed) — `api-rate-limit.test.ts` (12) |
| No session tokens in logs | Fixed (DEF-013) | `log-redaction.test.ts` fails on the old code, passes now |
| Money kept as Decimal, no implicit FX | Pass | classification + contract financials unit tests; non-USD without a recorded rate stays unclassified |
| No cascade deletes, no destructive migrations | Pass | 5 migrations reviewed: `ADD COLUMN`, `CREATE TABLE`, `DROP NOT NULL`, foreign keys `ON DELETE RESTRICT` |
| Audit trail on every new mutation | Pass | asset status, schedule create/update/complete, invoice post warnings, licence relink (field names only, never the licence key) |
| Concurrency on maintenance completion | Pass | row lock + unique `(schedule, due date)`; replay returns the original record |
| Scheduler single-instance | Pass | PostgreSQL advisory transaction lock `72150001` |
| Automatic hosted deploys | Blocked by config | `netlify.toml` ignore (fail-closed), `render.yaml autoDeploy: false` |

## Delivery package hygiene

- Built from tracked files only (`git archive`). Excluded: `.env*` except `*.example`, `data/`, `storage*`,
  `apps/web/e2e/.auth/` contents, build output, `node_modules`, logs, test reports, backups, and the client PDFs
  under `requirements/`.
- Tracked text was scanned for cloud connection strings and common token formats (Neon `npg_`, GitHub `ghp_`,
  `sk-` keys): **none found**.
- `apps/api/.env.staging.example` (pre-existing) contains **sample** values (`itdms_staging_local_only` password
  and a hex sample session secret). They are placeholders for a local rehearsal, not real credentials, but must
  never be used on the client server: generate a new `SESSION_SECRET` and database password at install time.

## Open items (not fixed in this release)

| Item | Risk | Recommendation |
|---|---|---|
| PO list/detail show totals to every `purchaseOrders.read` user (pre-existing) | Low–Medium (internal finance visibility) | Client to decide whether PO totals need `invoices.read`/`budgets.read` |
| `/admin` page has no in-page "no access" message | Low (API refuses all data) | UX follow-up |
| Over-PO / over-contract invoice posting is a warning, not a block (D-09) | Business-rule risk | Client to confirm; switch to 422 is a one-line change |
| Backup / restore scripts not executed here | Operational | Run the rehearsal on the client PC before go-live (`DEPLOYMENT_READINESS.md`) |
| `next lint` deprecated upstream | None now | Migrate to ESLint CLI when moving to Next 16 |
