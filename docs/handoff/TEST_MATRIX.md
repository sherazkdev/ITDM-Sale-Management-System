# ITDMS — Test Matrix (final code, 3 December 2026)

All runs used **disposable** databases only (`itdms_test`, `itdms_e2e`) on an embedded PostgreSQL 17.5 cluster
bound to `127.0.0.1:55440`, created in the session scratch directory. No dev, staging, Neon or client database was
touched. Workstation: Windows 10 Pro, Node 24.15.0.

## Summary

| Suite | Command | Result | Duration |
|---|---|---|---|
| API (Vitest + supertest, real PostgreSQL) | `npx vitest run` in `apps/api` | **51 / 51 files, 170 / 170 tests passed, 0 skipped** | 16 m 11 s |
| Web unit (Vitest) | `npx vitest run` in `apps/web` | **19 / 19 files, 80 / 80 tests passed** | 17 s |
| E2E (Playwright, Chromium desktop, production build `next start`) | `npx playwright test` — **one full run** | **325 passed, 0 failed, 0 skipped, 0 did not run** | 13 m 24 s |
| HTTP 429 during the E2E run | count of `"statusCode":429` in the API request log | **0** | — |
| API typecheck / lint | `tsc --noEmit`, `eslint src tests` | clean / clean | — |
| Web typecheck / lint | `tsc --noEmit`, `next lint` | clean / clean | — |
| Web production build | `next build` | OK (all routes incl. `/maintenance/schedules*`) | — |

**Historical baseline** (from the handoff): 264 passed, 25 failed, 22 did not run, caused by an HTTP 429 cascade.

## E2E run history in this release (nothing hidden)

| Run | Result | Cause | Action |
|---|---|---|---|
| Run 1 | 314 passed, 2 failed, 9 did not run, 0 × 429 | Two specs still selected the Add Stock **Category** field, which the client asked to remove. The 9 not-run tests are serial dependents of those two. | Specs updated to assert the field is **absent**, then continue the same flow. One pre-existing `test.skip(!categoryId)` was **removed**, which makes the test stricter. |
| Run 2 (final) | **325 passed, 0 failed, 0 not run, 0 × 429** | — | Accepted result. Single complete run, not combined from partial runs. |

No test was deleted, skipped, marked `fixme`, or given weaker assertions. A diff of all test folders since the
baseline commit `d44688c` shows no added `.skip`, `.only`, `.fixme` or `test.fail`.

## New tests added in this release

| File | Tests | Covers |
|---|---|---|
| `apps/api/tests/unit/phase02-05-domain.test.ts` | 19 | asset transitions, LVO/PO boundary + rounding, FX rules, contract financials worked example, calendar months (31 Jan, leap year), scheduler gate |
| `apps/api/tests/http/phase02-05-acceptance.test.ts` | 16 | end-to-end API: category-free stock, status/dispose/write-off, PO with lines, FX, contract financials = budget = search, invoice contract derivation, over-limit warnings, quarterly schedules (advance, idempotency, pause, end), search fields |
| `apps/api/tests/http/phase08-new-endpoints-rbac.test.ts` | 4 | 401 / 403 on every new endpoint, IT Staff limits, finance fields hidden in search |
| `apps/api/tests/unit/log-redaction.test.ts` | 1 | session cookie never written to the request log (fails on the old code) |
| `apps/api/tests/unit/api-rate-limit.test.ts` | 12 | per-session buckets, address ceiling, fail-closed overrides |
| `apps/web/tests/po-classification-preview.test.ts` | 5 | LVO/PO preview matches server rounding exactly |
| `apps/web/tests/po-search-fields.test.ts` | updated | search page reads the real API field names |

## Not tested here

| Item | Reason |
|---|---|
| Installation on the client PC / offline Windows server | No client hardware available |
| Backup and restore scripts | No `pg_dump`/`pg_restore` on this workstation |
| Browsers other than Chromium | Project Playwright config runs Chromium desktop only |
