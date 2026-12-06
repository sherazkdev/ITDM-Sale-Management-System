# Defect register and fixes

## 2026-12-06 security/rehearsal findings

- **Backup false success (fixed/PASS):** include-storage with nonexistent root produced backup_complete/0 files. Backup engine now requires explicit existing storage, returns structured nonzero failure;5 regression checks pass. Evidence backup-missing-storage-reproduction.log, backup-security-tests.log.
- **Official print flag (fixed/PASS):** original useFirstPageNumber=false became true through ExcelJS writer. Exporter omits the unused default before serialization; source2/2 and API5 HTTP2/2 compare full styles/page setup/DB values successfully. Evidence official-workbook-gates.log (initial FAIL), official-workbook-source-gates.log, official-workbook-api5-gates.log.
- **Windows helper safety (source corrected/runtime pending):** new package ACLs avoid broad inherited data access; scheduler logs errors and uses limited privileges; stop requires process identity receipt instead of blind PID termination. Non-admin isolated ACL probe and18 script parses pass; real signed startup/stop/reboot/task tests not executed.
- **Public client references (unresolved confidentiality FAIL):** two baseline PDF blobs confirmed on public remote main; initial607d793. No unauthorized deletion/history rewrite/privacy change. Exact findings/remediation in SECURITY_AND_WINDOWS_FINAL_GATES_2026-12-06.md.

## Delivery audit additions - final API4

**Malformed document encoding (fixed/PASS):** POST documents/uploads with valid owner/text MIME and `@@@not-base64@@@` returned201 and persisted7 corrupted bytes. Buffer.from does not throw for malformed base64. Added canonical decoder (`modules/documents/decode-document-content.ts`), used by document service before storage.4 node regression tests pass; real API4 rejection/valid-download/access test run3/3 including setup passes. No residual runtime blocker for this fix. Evidence delivery-invalid.log, document-encoding-unit.log, api4-attachments.log.

**Windows preparation defects (source corrected; runtime gates pending):** build continued after native failures; rehearsal defaulted to personal5433 and printed password; weekly task resolved wrong app root and bypassed policy; package could omit official templates, include private resources or generate incomplete/self-referential manifest; startup could launch API before discovering mismatched web proxy/artifacts. Corrected scripts/windows helpers.4 safe guard tests and18 parser checks pass; full installation/scheduler/reboot NOT RUN due signing/runtime prerequisites. Details WINDOWS_DELIVERY_READINESS.md. Existing data and services untouched.

## Latest Build4/API3 resolution

Blank optional-email creation and contract unchanged-date Save defects now PASS real-browser/database verification. User administration audit fixes now PASS through running HTTP API: actor/request IDs, safe metadata, create/update/role writes, revocation and duplicate side effects verified. Logs: build4-pending.log and build4-contract.log under .reference. Initial contract rerun failed only its search exact-text selector (actual link includes renewal status); corrected full-name and exact-href assertions pass. Earlier BLOCKED references for these three fixes are historical. No new application change or service restart performed during this closure.

| ID | Reproduction / observed evidence | Root cause | Changed files | Regression | Status |
|---|---|---|---|---|---|
| C-01 | Existing order changed LVO/PO when totals crossed USD 2,000 | Type recomputed from amount/FX after each line change | purchase-order.service/schema/routes; shared order screens | Explicit PO/LVO and historical-null API tests | API verified; browser BLOCKED |
| C-02 | Only one combined procurement register and form | Shared UI exposed both types without explicit workflow | navigation; OrderList/Create/Detail/Edit; route wrappers | Navigation test; API separate listings; browser scenarios | Browser BLOCKED |
| C-03 | Asset Categories menu, columns and filters remained | Superseded category UI not fully removed | navigation, asset list, dashboard filter | Navigation and no-category stock tests | API/unit verified; browser BLOCKED |
| C-04 | Employee name/phone and multi-module searches unavailable | Exact identifier-only controller and PO-only route | employee controller/repository/schema; search modules/page | Integrated search/privacy tests | API verified; browser BLOCKED |
| C-05 | Search PREV-1 returned an unrelated employee during import-preview test | Non-phone identifier was stripped to digit 1 for contact matching | field-search.ts; global-search.ts | Original import-preview assertion retained; added unrelated-identifier regression | PASS: fresh UTF8 full suite176/176 |
| C-06 | Format currency with US or U throws RangeError | Live input passed directly to Intl currency formatter | web/lib/utils.ts | Currency edit unit regression | 83-test frontend suite PASS; browser reproduction not claimed |
| C-07 | Original USB/backspace application error | Unknown: revised browser tests cannot reach usable login | Scoped search state/cancellation/error UI; browser regression file | USB→US→U→empty, rapid edits/scopes/errors | BLOCKED: original exception not reproduced |
| C-08 | Browser login blank; CSS MIME rejection and JS HTTP 400 | Running Next process references different build assets from disk | Separate `.next-acceptance` build option; no running process terminated | Playwright setup + diagnostic network capture | Resolved by operator; Build2 verified and browser login passes |
| C-09 | Running authenticated /search and /low-value-orders return 404 | API process predates corrected routes | Revised source built/tested separately | In-process API acceptance passes | Resolved by operator; new PO/LVO browser/API flows pass |
| C-10 | New XLSX content test could not load response.body | Supertest response needed explicit binary parser | client-corrections.test.ts | Buffer collection then ExcelJS load | Test harness fixed; both workbooks parsed |
| C-11 | Return used issue sender/receiver; requester could contain a reference number | Shared field map ignored handover direction and requester label | asset-movement-official-export.ts | Exact D19/D21/D23/D25/style assertions | PASS: strengthened workbook tests8/8 |
| C-12 | Delivery source differed from integrated HEAD in backup script | Prisma schema URL query passed to pg_dump | scripts/backup-itdms.mjs | Source reconciliation; argument-array invocation | Code corrected; pg_dump/restore execution BLOCKED |
| C-13 | Prisma generate returned EPERM renaming query-engine DLL | Running Windows API holds DLL | No process forcibly stopped | Typecheck/API tests use generated client; clean generation still required | BLOCKED under no-restart instruction |

Safe source baseline: clean integration branch at `eb5ed9c65fda737581a66ce35f45274de43fef8b`; 603 source/script/package files compared with delivery. Only delivered `scripts/backup-itdms.mjs` differed, and its schema-query fix was reconciled using execFileSync argument arrays. No reset, cherry-pick, push, merge, deployment or production database operation occurred.

Unresolved functional gates: all browser CRUD/persistence flows; original USB exception; complete branded order export fidelity; history snapshot behavior after employee/location master edits; Windows packaged/offline startup; backup/restore rehearsal; original clarification PDF; D-09/D-15. This report is not a production-readiness statement.

C-14: Windows test cluster inherited WIN1252, causing actual Urdu/emoji search HTTP 500. Verified data directory and encoding; created new disposable UTF8 databases and set embedded-cluster initialization to UTF8/C. No existing database altered. Strengthened targeted tests 8/8 and fresh full suite176/176 PASS.
C-15: LVO lookup-by-number lacked detail-by-ID type guard. Added stored-type validation and matching regression assertions; source/build corrected.
C-16: Browser error assertion matched Next.js route announcer plus inline error. Scoped locator to main; rerun pending.
C-07 update: real USB backspacing now passes; original exception was not observed, so original root cause is still unproven.

## Completed browser checkpoint

`.reference/browser-resumed.log`: 31 scenarios, 28 PASS / 3 FAIL. Six recoverable HTTP errors (400/401/403/404/429/500), delayed scope/clear and mobile search PASS. Connected vendor create/edit/archive, vendor-contract-PO, invoice posting/payment/balance, budget allocation, employee create/edit/deactivate, serialized asset issue/return, maintenance completion, software, document upload, PO hub and audit scenarios PASS. These are the named scenarios, not proof of every action/permission in each module.

PO/LVO failures were ambiguous heading locators after successful database persistence; corrected to heading level 1. `.reference/order-browser.log`: 3/3 PASS (login plus PO and LVO). Both verify multiple lines, PKR200000, independent PostgreSQL persistence, reload, subject edit persistence, separated listings and mismatched route rejection.

USB backspace initially passed but failed on repetition: Assets search expected US and reverted to USB. Shared use-list-url-state navigated via router.replace on every keystroke. Changed to native history replacement, which installed Next.js app-router explicitly synchronizes with useSearchParams; reads current location to preserve successive patches. This is a reproduced input-state regression, not an observed Application error exception. New separate `.next-acceptance-next` artifact requires operator switch and browser rerun. Running services were not stopped. Complete acceptance remains OPEN.

## Latest extended verification

Extended browser run: **23 PASS / 1 FAIL / 4 NOT RUN** out of28 (`.reference/extended-browser.log`). Failure: old wave3 inventory fixture POSTed a PO without required explicit orderType, correctly receiving422. Fixture now specifies PO; unchanged persistence assertions rerun: **7/7 PASS** including setup (`.reference/inventory-rerun.log`). The extended run passed decimal stock issue/return/write-off/replenishment/history, insufficient stock/excess return, employee profile/removal safeguards, official issuance browser download, invoice posting/partial payment/balance, budget totals and payment idempotency. No client decision D-09/D-15 was inferred from passing existing behavior.

New backspace-state fix builds successfully to `.next-acceptance-next` (`.reference/build-search-fix.log`). User asked to switch web only using ITDMS_ACCEPTANCE_BUILD=2; pending. No service restarted by agent. Full browser suite and exhaustive action-by-action/denied/invalid-input matrix remain incomplete. Counts above are separate runs with overlapping setup/scenarios; do not sum them into unique coverage.

## Build 2 verified and backspace regression passed

Served login HTML contains Build2 ID `8ettXCmwRlqJyiPq6TWoT`, identical to `.next-acceptance-next/BUILD_ID`; API readiness and login HTTP200. Neither service restarted by agent. Reproduced USB-to-US-to-U-to-empty regression repeated five times across Global Search, Assets and Employees, including rapid editing, clear, punctuation/Unicode, reload/navigation and uncaught-page-error checks: **6/6 PASS including login** (`.reference/build2-backspace.log`). This verifies the input-reversion fix; the originally reported Application error exception was not independently reproduced. Remaining browser scenarios running separately. Existing disposable fixtures retained; this is targeted regression verification, not a claim of a fresh empty full-suite run.

Build2 final defect checkpoint: C-16 scoped-alert tests all passed on rerun. Required-label and heading-selector ambiguities corrected without removing persistence assertions. Assets input reversion reproduced (USB expected US, actual USB) and fixed in `use-list-url-state.ts`; repeated browser regression5/5 plus login PASS on Build2. Original unhandled Application-error stack remains unobserved. Old inventory PO fixture omission corrected to explicit PO;7/7 inventory rerun PASS. No application failures were hidden by log suppression.

Build2 completed checkpoint: backspace regression five repeats plus login6/6 PASS. Broader run262 PASS /1 FAIL /1 SKIPPED of264; old search-hub setup lacked explicit PO type and received422. Fixture corrected; search-hub setup and UI linked-record checks plus expanded PO/LVO mobile screens rerun4/4 PASS. No service restarted. Evidence: `.reference/build2-remaining.log`, `.reference/build2-final.log`, `.reference/build2-backspace.log`. No previously failed case in this turn remains failing; exhaustive client acceptance remains open.
# 2026-12-05 additional defects

- **Admin blank optional email:** `/admin` Create user, complete mandatory fields, leave email blank, click Create: invalid-email validation prevents POST. Root cause optional schema accepts undefined but form supplies empty string. Fixed validators and create/update serialization;2 unit tests pass. Build2 failure retained in gaps-last.log; final runtime rerun BLOCKED.
- **Missing user mutation audits:** create/update/setRoles service paths lacked audit writes. Added transaction-bound actor/request-aware audit entries, session revoke on lock/deactivate and duplicate-email409.5 acceptance PostgreSQL source-service checks pass including audit-failure rollback. HTTP runtime rerun BLOCKED until API3.
- **Contract edit cannot save unchanged dates:** create contract via API then Edit, change value/status only, Save; dialog remains open. Full ISO timestamps fail HTML date/date-only schema. Source date slicing plus visible validation errors added. Browser failure evidence gaps-contract-role.log and screenshot; regression asserts loaded dates, DB value, refresh/search. Final web4 runtime rerun BLOCKED.
- **Deployment safeguards:** removed destructive restore target replacement, implicit Docker target selection, silent archive failure, default retention deletion and packaging /MIR; added configured host/port startup wait. Isolated35-table restore passes; host backup passes. Packaged Windows/weekly scheduler execution still unverified.

## Earlier defect history
