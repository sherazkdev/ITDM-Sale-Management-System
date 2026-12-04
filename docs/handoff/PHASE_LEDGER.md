# ITDMS — Phase Ledger (Phases 00–12)

Local commits only (no remote). Final test numbers are in `TEST_MATRIX.md` and `FINAL_VERIFICATION_REPORT.md`.

| Phase | Scope | Status | Commit | Verification |
|---|---|---|---|---|
| P00 | Baseline: local git checkpoint of the supplied source, disposable test cluster, baseline audit | DONE | `d44688c` | `npm ci` OK; API typecheck PASS; a baseline sample of 5 API test files passed 5/5 (a full baseline run was impractical at ≈5 min per file — DEF-012). Migration-vs-schema diff showed **2 pre-existing drifts** (unique partial indexes created in raw SQL by `20261031073919_init_itdms_core`; Prisma's schema cannot express them). This release adds no drift. |
| P01 | Playwright 429 cascade (DEF-007) + API harness speed (DEF-012) | DONE | `4f50587` | `api-rate-limit.test.ts` (12); full Playwright runs with 0 × HTTP 429 in the API log |
| P02 | Employee audit; Assets/Non-Asset: Category out of Add Stock, manual unique code, Update Status / Dispose / Write-off, decimal ledger | DONE | `4f50587`, `3820dd8` | Employee suites unchanged and passing; acceptance Phase 02 block; E2E lifecycle + wave3 |
| P03 | Vendors / PO / LVO classification from line totals, manual FX, no internal approval, PO document fields, supplier code | DONE | `4f50587`, `3820dd8` | unit classification, acceptance Phase 03, web preview test, E2E lifecycle |
| P04 | Contracts / invoices / payments / budgets: posted-only consumption, no double count, contract currency + financials, invoice contract from PO, over-limit warnings | DONE | `4f50587`, `3820dd8`, `30acb1f` | budget-phase2 (5), unit worked example, acceptance Phase 04, wave3 finance E2E |
| P05 | Quarterly maintenance schedules + unattended scheduler (DEF-006, DEF-011) | DONE | `4f50587`, `3820dd8` | unit calendar tests, acceptance Phase 05, E2E routes |
| P06 | Global PO search fixes (DEF-001, DEF-002) | DONE | `4f50587`, `3820dd8` | acceptance search assertions, `po-search-hub`, web `po-search-fields`, E2E PO search |
| P07 | Official XLSX templates | DONE (verified unchanged) | — / DEF-014 test fix | `official-templates-bootstrap`, `prompt25-asset-official-export`, E2E official download |
| P08 | RBAC on new endpoints, log redaction (DEF-013) | DONE | `30acb1f` | `phase08-new-endpoints-rbac` (4), `log-redaction` (1) |
| P09 | UI/UX button audit | DONE | docs | `UI_BUTTON_AUDIT.md` |
| P10 | Full test campaign (API, web unit, E2E single full run) | DONE | — | `TEST_MATRIX.md` |
| P11 | Windows offline deployment, backup/restore | PARTIAL | `30acb1f` | Scripts hardened (mandatory pre-migration backup, telemetry off, auto-deploy guard). **Not executed**: no client PC, no `pg_dump` here |
| P12 | Handoff docs, ZIP, checksums | DONE | docs commit | `README_START_HERE.md`, `docs/handoff/*`, `CHECKSUMS.txt` |
