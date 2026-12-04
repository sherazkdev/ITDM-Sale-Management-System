# ITDMS — Final Verification Report

**Overall status: PARTIAL — NOT PRODUCTION READY.**
The software scope of Phases 00–12 is implemented and passes every automated test in single complete runs.
It is not production-ready yet because three steps can only happen on the client's PC and were not done:
real Windows installation, backup/restore rehearsal, and client sign-off.

## 1. Results

| Check | Result |
|---|---|
| Playwright E2E, one full run | **325 passed · 0 failed · 0 skipped · 0 did not run** (historical: 264 / 25 / 22) |
| HTTP 429 responses during that run | **0** |
| API tests | **170 / 170** (51 files), 0 skipped |
| Web unit tests | **80 / 80** (19 files) |
| Typecheck, lint, production build (API + web) | clean |
| Tests skipped, deleted or weakened | **none** (one pre-existing conditional skip removed) |

Details and run history: `TEST_MATRIX.md`.

## 2. Requirement status

| Area | Status |
|---|---|
| 429 cascade fixed (per-session rate limits, production security unchanged) | DONE |
| Employee audit | DONE (regression suites pass, no change needed) |
| Assets / Non-Asset (no Category in Add Stock, manual unique code, Update Status / Dispose / Write-off, decimal ledger) | DONE |
| PO / LVO from line totals (< USD 2,000 = LVO), manual documented FX for PKR, no internal approval | DONE |
| Contracts / invoices / payments / budgets without double counting | DONE |
| Quarterly maintenance (3 calendar months) + unattended reminders | DONE |
| Global PO search fixes | DONE |
| Official XLSX templates | DONE (verified unchanged) |
| RBAC on all new endpoints | DONE |
| UI/UX button audit | DONE |
| Windows offline deployment scripts | DONE (static), **not executed** |
| Backup / restore | **BLOCKED here** — no `pg_dump` on this workstation |
| Real client-PC installation / UAT | **BLOCKED here** — no client hardware |
| Reconcile `ORIGINAL_REFERENCE_ONLY` | **BLOCKED** — not supplied |
| GitHub push | **Not done** — no authorised remote (local commits only) |

Per-requirement mapping: `REQUIREMENTS_TRACEABILITY.md`.

## 3. Safety statement

- Tests ran only against `itdms_test` and `itdms_e2e` on a disposable local cluster. No live, dev, staging,
  Neon or client database was contacted.
- No destructive reset, force push, Docker prune or live seed was used. No commit was pushed.
- Production security settings (CSRF, session cookies, rate limits) are unchanged in production. The only
  test-time override (higher rate limit) is accepted solely for loopback plus a test database name, and is
  refused otherwise.
- The delivery ZIP holds no `.env` files, secrets, database files, dumps or client documents (see
  `SECURITY_REPORT.md`, `CHECKSUMS.txt`).

## 4. Before go-live

Follow `DEPLOYMENT_READINESS.md`:
1. Install the PostgreSQL client tools.
2. Back up.
3. Run a restore rehearsal.
4. Copy the client's official `Issuance.xlsx` / `Return.xlsx` into `storage/client-templates/` (not in the ZIP).
5. Run `build-production.ps1 -RunMigrations`.
6. Start the services and run the smoke test.
7. Check the scheduler.
8. Get client sign-off on the screens listed in `RELEASE_NOTES.md`.
9. Ask the client to confirm the implementation defaults in `DECISION_REGISTER.md`, especially D-09
   (over-invoicing warning vs block) and D-15 (missed expiry milestones).
