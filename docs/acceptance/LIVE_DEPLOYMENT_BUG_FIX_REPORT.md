# Live deployment defect report - December 6, 2026

Latest reconciliation: operator confirms14 applied migrations through the November13 recipient migration, with seven pending. See [exact seven-migration and recovery procedure](NEON_SEVEN_MIGRATION_RECOVERY.md). One full synthetic local rehearsal PASS:32 tables' original fields unchanged, existing Full Admin fixture/grants preserved,21 checksums matched,6 affected Prisma reads passed and baseline restored twice. Neon backup/clone/restore verification remains BLOCKED; none exists yet. No production mutation performed. Official Excel404 remains separate.


**P0 diagnosed; production recovery BLOCKED. Local UI fixes are verified, not deployed.** Branch `fix/live-schema-copy-2026-12-06`, base `5db1ce3`. Read-only GitHub compare against main: ahead2 commits, no changed files. Operator confirms live Render merge `450ac46082864982612c7d4b4608a8457fda9cc6`. No production credentials used, production SQL executed, operator services restarted, existing roles changed, or code pushed by this agent. New isolated test roles/records are fixture-only.

## Confirmed production root cause

The operator retrieved actual Render runtime logs and supplied the following evidence. These are **operator-provided production logs**, not independently retrieved by this execution. Render MCP appeared later but has no selected workspace; no workspace was inferred or changed. Neon history is still unavailable.

| Endpoint / job | Exact evidence | Root cause / status |
|---|---|---|
| Vendors | HTTP500/P2022; request `ed9e7b01-9579-46ca-ac95-4a02b4b3dea1`; VendorRepository.list | Missing vendors.supplier_code; schema recovery BLOCKED |
| Purchase Orders | HTTP500/P2022; `078834da-af8f-4f23-8762-0db9eaa5124d` | Missing purchase_orders.order_type; schema recovery BLOCKED |
| Contracts | HTTP500/P2022; corrected ID `6a488145-b53b-49b7-ba4d-43a909e4c3cf` | Missing contracts.currency; schema recovery BLOCKED |
| Invoices | HTTP500/P2022; `1d938ab6-b944-4841-a329-c4ac428a24ca` | Related purchase_order query selects missing order_type; BLOCKED |
| Low Value Orders | Shared OrderList and purchase-order list API/schema | Same failure path expected; separate live request correlation NOT RUN |
| Maintenance scheduler | P2021 public.maintenance_schedules missing | Same release/schema mismatch; recovery BLOCKED |

Local query review corroborates the relations: PO and contract lists include Vendor; invoice list includes PurchaseOrder. Prisma selects mapped scalar columns even on otherwise valid related rows. Empty records do not excuse a query error. `health/ready` only executes SELECT1, so success does not prove schema compatibility. The blueprint builds/generates Prisma but does not migrate; its actual deployment configuration/history still needs operator verification.

All21 migrations reviewed. A new read-only inspector returns complete applied/pending/failed/checksum metadata and role digests. The four missing fields alone did not establish the pending list; the operator has since confirmed exactly seven pending migrations. Local control has21 matching applied migrations. Important additional blocker: historical phase03 migration automatically classifies existing USD orders using the superseded2000 threshold. Original migration is unchanged; a separate schema-only candidate preserves historical NULL types. Older pending finance/RBAC migrations also require review rather than blanket deployment. See the [gated recovery procedure](LIVE_RETEST_AND_RELEASE_CHECKLIST.md).

## Local defects corrected

| Defect | Root cause / changed files | Verification |
|---|---|---|
| API failure also renders empty list/count/pagination | Four page components render the table unconditionally after error banner; OrderList serves both PO/LVO. New `components/common/ListLoadBoundary.tsx` makes failure and list mutually exclusive, offers Retry/status-specific guidance and request reference. Vendors, contracts, invoices pages and OrderList use it. | Five real API list/read/paging/refresh tests + five injected500-to-empty retry tests PASS on separate webBuild5. |
| Malformed API response can throw TypeError or be treated as valid data | `lib/api/client.ts` cast unknown JSON and dereferenced error/meta; accepted success envelope with500 and non-array list. Added envelope/list checks; retained statuses and validation details; no authentication or permission changes. | Before:6FAIL/2PASS. After:8/8PASS; related auth/download tests10/10PASS. Browser null/401/403/429 scenarios4/4PASS. |
| Missing official template exposes internal filesystem path | Actual local GET issuance16 and return17 returns404 with absolute template path. Safe actionable message now in `asset-movement-official-export.ts`, no template/source rewrite. | Source tests2/2PASS; deployed HTTP wording NOT RUN (operator API untouched). |
| Superseded policy still stated as confirmed in handoff | D-01/02/03/04 and D-17 contradicted latest explicit requirements. Updated documentation only, including historical migration warning; D-09/15 remain unresolved. | Source reconciliation; original SQL/checksums/roles unchanged. |

## Current local export failure (not hidden)

The selected asset browser scenario created an asset without category, saved an employee, issued and returned it, then refreshed successfully. Official Return download timed out; direct API requests independently confirmed **404 for both missing configured workbooks**, under `storage/client-templates`. Original references remain available separately. No files provisioned into the active runtime and no restart performed. Classify full scenario **FAIL**, remediation **BLOCKED pending operator template configuration/provisioning**. Previous API5 workbook2/2 evidence remains historical and is not overwritten. Latest test-owned frontend3042 was stopped by its own handle only; operator3040/3041 preserved.

## Suspicious production states

- Employee directory intentionally waits for a nonempty search (`enabled: debouncedSearch.length > 0`) and initially says to search. A blank initial table does not establish zero employees. Verify an authorized name/number search and issued-asset holder IDs before any correction. Production rows were not inspected.
- Software license status is stored (create defaults ACTIVE); expiry is a separate date, with no automatic status rewrite in LicenseService. An expired ACTIVE record is representable. Whether that exact live row is intentional remains unverified; no policy/status changes made.
- Budget charts do not prove invoice/payment/ledger existence. Local linked finance persistence and idempotency passed; production counts/reconciliation remain operator read-only checks.

## Evidence and release decision

New unit/source/PostgreSQL migration checks: **21PASS/0FAIL** (web18 + template2 + phase03 preservation1). Targeted browser run: **19PASS/1FAIL**, including one authentication setup;18 passing business scenarios and one failed export scenario. No skips. Initial old-build browser probe1PASS/1FAIL was inconclusive (blank page/route announcer) and is not counted as a successful defect reproduction. Old malformed-response tests6FAIL/2PASS are resolved by the named rerun. No full262-test suite rerun.

Evidence under ignored `.reference/`: `live-response-before.log`, `live-response-after.log`, `live-template-error-tests.log`, `live-ui-regressions.log`, `live-ui-regression-results/`, `local-migration-readiness.json`, `live-web-build5.log`, `live-web-typecheck-final.log`, `live-web-lint.log`, `live-api-typecheck.log`, `live-api-lint.log`, `live-api-build.log`. Recovery SQL passed on connection-private PostgreSQL TEMP tables only (`live-phase03-preservation.log`); production execution/production restore rehearsal/authenticated live retest remain NOT RUN. No claim of complete production readiness.

**Recommendation:** continue supervised local UAT; **production release BLOCKED** until schema recovery, export configuration, live retests and prior release gates pass.

Final operational checks: API3040 readiness200 and web3041 login200; test-owned3042 closed. Live Render and proxied readiness timed out after15seconds from this execution; no outage conclusion is inferred. Initial live login200/anonymous Vendors401 checks do not establish authenticated module acceptance. Evidence `live-final-connectivity.json`. Five post-repair live register checks are **BLOCKED (5), not run**; they are separate from the20 local browser executions.

Build/quality gates PASS: separate webBuild5 (`zE37KNuxppBLMiVY6dIK7`), separate API compile `dist-live-corrections`, API/Web typecheck and lint, and git diff whitespace check. Web tooling emitted its existing next-lint deprecation notice. Staging empty; all changes remain local/uncommitted. Release scan819 text files: no tested credential-pattern candidates/new forbidden tracked artifacts; baseline two client PDFs still require owner disposition. Migration originals and client references unchanged.
