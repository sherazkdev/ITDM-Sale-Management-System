# ITDMS — Defect Log

Defects DEF-001…DEF-012 were confirmed by reading the supplied source before any change (see
`BASELINE_AUDIT.md`). DEF-013…DEF-016 were found during this work. Every **Fixed** entry has a test that fails on
the old code or exercises the corrected path.

| ID | Severity | Summary | Status | Fix | Evidence |
|---|---|---|---|---|---|
| DEF-001 | High | PO search budget subtracted a paid invoice twice (committed + payment) | **Fixed** | Search uses the Budget module's `computeBudgetUsdMetrics` per allocation, plus this PO's own posted/paid amounts | `phase02-05-acceptance` › contract financials test asserts search = budget summary (8,000 / 2,000 / 42,000) |
| DEF-002 | High | Web PO search read field names the API never sends (blank status/price/dates, `/maintenance/undefined` links, duplicate row keys) | **Fixed** | Web DTO + page aligned to `assetStatus`, `purchaseCost`, `transactionId`, `maintenanceId`, `requestDate`, `completionDate` | web `po-search-fields.test.ts` (legacy keys asserted absent); API acceptance asserts real names |
| DEF-003 | Medium | Maintenance record update ignored `contractId` | **Fixed** | Update connects/disconnects contract and PO; 422 for unknown links; schedule-owned records keep their links | acceptance › "maintenance record update re-links the contract" |
| DEF-004 | Medium | Licence update ignored `vendorId` / `purchaseOrderId` | **Fixed** | Update connects/disconnects both; audit records field names only (never the licence key) | acceptance › "license update re-links vendor and purchase order" |
| DEF-005 | Medium | PO created with $0 header, no LVO/PO type, wrong "no SAP approval" message | **Fixed** | Header + lines created atomically, type from saved lines, message states external approval | acceptance Phase 03 block; web preview test |
| DEF-006 | High | Reminders only ran when someone called the job endpoint | **Fixed** | In-process scheduler with advisory lock (production default on) | unit `scheduledJobsEnabled`; maintenance scan test |
| DEF-007 | High | One rate-limit bucket for the whole organisation behind the Next proxy → historical 429 cascade | **Fixed** | Per-session buckets + per-address ceiling; overrides fail closed | `api-rate-limit.test.ts` (12 tests); full Playwright run: 0 × HTTP 429 in the API log |
| DEF-008 | Medium | Category mandatory in Add Stock | **Fixed** | Category removed from Add Stock UX; columns nullable; admin page kept | acceptance › asset and non-asset without category; E2E lifecycle asserts field absent |
| DEF-009 | Medium | No Dispose Off / Write-Off / Update Status | **Fixed** | `POST /assets/:id/status`, history, audit; UI dialog | acceptance Phase 02 block; unit transition table |
| DEF-010 | Medium | No contract financials / currency | **Fixed** | `GET /contracts/:id/financial-summary`, contract currency | unit worked example; acceptance end-to-end |
| DEF-011 | Medium | No quarterly maintenance | **Fixed** | `maintenance_schedules` + module + UI | unit calendar tests; acceptance Phase 05 block |
| DEF-012 | Low | API test harness re-ran migrate + seed per file (~5 min/file) | **Fixed** | Migrate skipped when every migration folder is already applied; seed still runs per file | full API suite now ≈ 6–7 min for 49+ files |
| DEF-013 | **High (security)** | HTTP request log wrote the login **`Set-Cookie` session token** at `info` level (production default) | **Fixed** | pino-http redacts `res.headers["set-cookie"]` as well as request Cookie/Authorization | `log-redaction.test.ts` — fails on the old `app.ts`, passes now |
| DEF-014 | Low | `official-templates-bootstrap.test.ts` failed on any path containing a space (`URL.pathname` keeps `%20`) | **Fixed** | `fileURLToPath` | test passes from `C:\Users\ASIF COMPUTER\…` |
| DEF-015 | Low | LVO/PO preview could disagree with the server at half-cent line totals (float maths) | **Fixed before release** | Exact BigInt decimal maths, half-up like Decimal(18,2) | web `po-classification-preview.test.ts` |
| DEF-016 | Medium (ops) | `build-production.ps1 -RunMigrations` applied migrations with no backup | **Fixed** | Mandatory pre-migration backup, abort on failure | script review + PowerShell parse check (not executed against a client DB) |

## Pre-existing, not changed (recorded for the client)

| Item | Note |
|---|---|
| PO list/detail show totals to any `purchaseOrders.read` user | Unchanged behaviour; the new USD equivalent follows the same rule. Finance-only fields remain hidden in PO search, invoices and budgets. |
| `/admin` page has no page-level permission check in its component | The menu link is shown only with `users.manage`, and every user-admin API route requires `users.manage`, so a user who types the URL sees no data and cannot change anything. A page-level "no access" message would be a UX improvement. |
