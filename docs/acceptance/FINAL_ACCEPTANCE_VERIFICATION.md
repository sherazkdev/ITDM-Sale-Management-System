# Final acceptance verification - 2026-12-05

## Live-schema/copy checkpoint - December 6, 2026 (supersedes status only for this scope)

See [live defect report](LIVE_DEPLOYMENT_BUG_FIX_REPORT.md) and [operator recovery checklist](LIVE_RETEST_AND_RELEASE_CHECKLIST.md). Production missing-column/table failures confirmed by operator Render logs; no production fix executed. All21 migrations reviewed; operator now confirms14 applied and seven pending. See NEON_SEVEN_MIGRATION_RECOVERY.md: full synthetic14-to21 local rehearsal PASS with32 original-table fingerprints unchanged,6 Prisma reads and2 verified baseline restores. Production-copy backup/clone/recovery remains BLOCKED. Legacy phase03 classification backfill requires the preservation procedure; roles/Full Admin remain unchanged.

New focused checks:21/21 unit/source/temporary-table migration tests PASS; browser19PASS/1FAIL including setup. Five registers/read/paging/refresh/error/retry, contract Save/validation, finance persistence/idempotency, restricted search/finance/session and backspace PASS. Asset create/issue/return reached export, but full scenario FAIL because running API returns404 for missing original template files. Runtime repair is BLOCKED pending operator configuration/provisioning. Prior workbook/API/262-browser evidence remains historical, not invalidated or silently reused as a current PASS. No full-suite rerun.

| Module / action | Test data | Expected | Actual | Status | Evidence under .reference |
|---|---|---|---|---|---|
| Vendors/PO/LVO/Contracts/Invoices list, paging, refresh | Existing isolated acceptance rows | HTTP200, correct arrays/type and displayed persisted rows | Five real API/browser checks passed | PASS | live-ui-regressions.log |
| Five registers error/retry/empty | Injected500 then valid empty arrays | Failure distinct from empty; Retry recovers | Five browser checks passed | PASS | live-ui-regressions.log |
| Permission/session/rate/malformed response | Injected401/403/429/null | Guidance, no misleading table or uncaught exception | Four browser checks passed | PASS | live-ui-regressions.log |
| Contracts edit/validation/search/persistence | New GAP test contract | Saved values reload; duplicates/invalid dates rejected | Existing targeted scenario passed | PASS | live-ui-regressions.log |
| Finance and restricted search | New delivery/security fixtures only | Correct linked totals/payment replay and permission boundaries | Two existing targeted scenarios passed | PASS | live-ui-regressions.log |
| Search/backspace | USB to empty/rapid edit | No crash or reverted input | Targeted browser scenario passed | PASS | live-ui-regressions.log |
| Asset create/issue/return/export | New GAP asset/employee | Persisted movements and official Return download | Create/issue/return succeed; export404, browser times out | FAIL; runtime remediation BLOCKED | live-ui-regressions.log; live-export-current.json |
| Schema-only phase03 | TEMP-table USD0/1999/2000, PKR200000 | No historical reclassification; constraints work |1/1 passed, no public business tables changed | PASS | live-phase03-preservation.log |


## Final security and Windows gates - 2026-12-06 (latest)

Restored API execution additionally PASS: test-owned loopback3070 process served all10 restored attachments after login under production validation/CSRF, using non-admin account and new restored DB only. Own test process stopped afterward; live3040/3041 still200. This does not establish packaged Windows service/reboot acceptance. Evidence restored-api-startup.log; post-rehearsal-service-check.log.

[Consolidated report and single action plan](SECURITY_AND_WINDOWS_FINAL_GATES_2026-12-06.md). New backup tests5/5 PASS; security browser2/2 including login PASS; full DB+attachment restore PASS (35 full table fingerprints,10 attachment hashes); non-admin ACL/persistence probe PASS; source workbook2/2 and API5 HTTP workbook2/2 PASS. API5 build/API lint/API+Web typecheck PASS. Initial workbook print-setting failure and backup missing-storage false-success are corrected with targeted evidence. No full suite rerun or agent service restart.

**Confidentiality gate FAIL:** repository public and both baseline requirements PDFs available on remote main, matching local blob hashes; internal requirements/schema and named-author metadata exposed. No credentials or populated customer records found in those two documents; external copying unknown. No removal/privacy/history action authorized or performed. Staging remains empty. Production BLOCKED pending owner confidentiality disposition, signed isolated Windows install/reboot/scheduler, client PDF/D-09/D-15 and remaining coverage. Excel desktop fidelity **NOT RUN**. Existing six business/API4 attachment/262-browser evidence retained.

## Final client acceptance and Windows delivery checkpoint (latest)

**Continued supervised UAT is appropriate; production acceptance remains BLOCKED.** Operator activated API4; frontend4 and original PostgreSQL55448 unchanged. API readiness200/database up; test guard verifies the exact acceptance directory/database. New malformed-attachment defect is fixed and runtime-verified. No service restart/push/merge/deploy performed by agent. See [consolidated delivery report](WINDOWS_DELIVERY_READINESS.md) for full prerequisites, evidence, risks and exact manual handoff steps.

| New check | Latest actual | Evidence under .reference |
|---|---|---|
| Finance corrections, users.manage-only denial, posted immutability, payment retry, overpayment side effects, linked contract, budget utilized1050 and browser reload | PASS1 scenario | delivery-rerun.log |
| Non-asset EACH/FEET/KILOGRAM decimal roundtrip and overissue rejection | PASS3 scenarios;4/4 run including login | delivery-stock.log |
| API4 attachment owners/valid upload/download/audit/permissions and malformed/required-field rejection | PASS2 scenarios;3/3 run including login | api4-attachments.log |
| Strict encoding decoder | PASS4/4 | document-encoding-unit.log |
| Windows helper negative guards/manifest integrity | PASS4/4 | windows-delivery-guards.log |
| PowerShell parsing | PASS18 scripts, execution not implied | windows-parser-final.log |
| API4 production compilation/API lint/API+Web typecheck | PASS | build4-api.log; delivery-api-lint.log; delivery-final-typecheck.log |
| Windows read-only preflight execution | BLOCKED by unsigned-script policy, no bypass | windows-preflight-policy.log |
| Git release audit | Empty staging; no tracked test DB/env/dump paths or tested token-pattern candidates;2 baseline requirements PDFs need confidentiality review | release-file-audit.json |

Latest six new business scenarios: **6 PASS,0 unresolved FAIL,0 skipped/NOT RUN within that named scope**. This is targeted browser-runner/API/database coverage, not six complete browser form workflows: finance includes detail/reload, documents and decimal movements use real HTTP APIs. Previous full-suite evidence retained, not rerun. Initial logs preserve test-field/enum/status mismatches and the real malformed-upload201 failure (`delivery-gaps.log`, `delivery-rerun.log`, `delivery-invalid.log`). Those issues are resolved by the named reruns. Existing Build4 blank-email/contract and HTTP audit closure remains PASS.

**New application fix:** permissive Buffer decoding accepted malformed content and stored7 corrupt bytes. Document decoder now returns actionable400 before storage; canonical text/binary still roundtrip, invalid requests create no document link. API4 runtime verified; no new schema migration. Windows source corrections cover fail-fast build/migration, explicit new isolated rehearsal targets, password non-disclosure, scheduler app root, policy-respecting execution, package/private-artifact exclusions, controlled template provisioning, manifest completeness/self-exclusion and early startup artifact/proxy validation. Windows runtime installation/reboot/scheduler still unverified.

**Remaining mandatory gates:** missing clarification original; D-09 invoice exceeding PO/contract values and D-15 missed-reminder catch-up; Microsoft Excel desktop/print; signed-script packaged offline installation and reboot recovery; scheduled backup and complete attachment restore; release review of baseline private PDFs and uncommitted source. Further per-role/action/financial UI/export-value coverage is NOT RUN in full. Prior35-table restore and synthetic archive hash tests are not full production disaster-recovery acceptance.

All six supplied originals remain external and prior structural checks remain valid; original Excel hashes rechecked unchanged (`original-workbook-hashes-final.json`). Excel.Application registration not visible; desktop gate not claimed. Two differently named baseline requirement PDFs were already tracked; they remain untouched pending owner review and are excluded from runtime packaging. No claim of fully secret-free Git history is made.

## Current acceptance decision (supersedes historical checkpoints below)

**NOT production accepted; the three pending Build4/API3 regressions are now PASS.** The operator restarted ONLY the backend first, then switched the frontend to Build4. API3040 readiness200 reports database up. Served web3041 HTML matches Build4 ID `uxav64ysWR-7U054xxcIe`. Test guard independently verifies PostgreSQL55448 database `itdms_e2e_utf8` and original data directory before writes. API has no exposed build identifier and its listener process was not visible to the tool's process inspection; exact binary identity is not independently attested. The API3-specific HTTP audit/session behavior is independently verified through the running server and database. Evidence: `.reference/build4-runtime-verification.log` and tests below. No service was restarted by the agent; no existing database reset/dropped and no personal Docker5433 access.

### Latest targeted runtime closure

| Requested regression | Actual result | Evidence under `.reference/` |
|---|---|---|
| Blank-email admin creation | PASS: browser create201, edit/deactivate, refresh, independent PostgreSQL state, deactivated login401 | build4-pending.log |
| Contract date editing and Save | PASS: unchanged dates loaded as YYYY-MM-DD; value/status saved; refresh and DB210000.50/date verified; search result and destination verified; duplicate409 and invalid dates422 | build4-contract.log |
| HTTP audit behavior | PASS: create/update/role-removal each persist exactly one success audit for response request ID and authenticated actor; secret-free metadata; persisted user/role state; session revocation401; duplicate409 creates neither another user nor another success audit | build4-pending.log |

Initial targeted run:3 PASS/1 FAIL including setup; failure was the contract search test's exact-text selector, after save/DB/refresh had passed. Snapshot shows the actual result label combines number plus renewal status. Corrected selector asserts the full accessible link name and exact destination; contract-only rerun2/2 PASS including setup. **Final requested scope:3 PASS,0 unresolved FAIL,0 BLOCKED,0 NOT RUN.** No full262-test suite rerun. Web typecheck PASS (`build4-targeted-typecheck.log`). Only tests/documentation changed in this closure; no new application rebuild needed. Historical failed-run evidence retained.

### Newly executed coverage

The gap suite now contains44 named scenarios with latest PASS evidence across targeted runs, excluding repeated authentication setup: the earlier41 passing cases, two now-fixed Build2 failures, and the new HTTP audit case. This is not one clean44-case run or exhaustive client acceptance. Earlier fixture/selector failures are retained below and resolved by targeted reruns. No tests were skipped to hide failures.

| Run/check | Actual | Evidence under `.reference/` |
|---|---|---|
| Initial anonymous/reader/department browser batch | 23 PASS,2 FAIL (nonexistent document-list test route) | gaps-final.log |
| Correct document-metadata RBAC route rerun | 3/3 PASS including setup | gaps-rbac.log |
| New schedule/software/asset/privacy/Excel batch | 13 PASS,2 FAIL (incomplete fixtures) | gaps-crud.log |
| Schedule/Return fixture rerun | 1 PASS,2 FAIL (dialog/row selectors) | gaps-crud-rerun.log |
| Schedule/Return/notification/admin batch | 2 PASS,3 FAIL: schedule passes; Return/notification test selectors corrected; optional-email product defect | gaps-last.log |
| Return/notification/admin-with-email rerun | 4/4 PASS including setup | gaps-persist.log |
| Contract and role-revocation batch | 2 PASS,1 FAIL: role revocation passes; contract edit product defect | gaps-contract-role.log |
| Admin source-service integration against actual acceptance DB | 5 PASS,0 FAIL: atomic audits, deactivation/session revoke, role audit, rollback on failed audit, duplicate-email409 | admin-source-acceptance.log |
| Optional-email frontend regression | 2 PASS,0 FAIL | admin-email-tests.log |
| API/Web typecheck; API lint | PASS | final-gap-typecheck.log; final-gap-api-lint.log |
| Separate API3 compilation; web3 production build | PASS; web3 ID `_vzL2ZCyJDJEv0Nv7f1Tb` | build3-api.log; build3-web.log |
| Non-destructive PostgreSQL restore | PASS:35 source snapshot table counts match;0 unvalidated foreign keys | restore-final.log; itdms_restore_acceptance_1796441129936/evidence.json |
| Host backup with synthetic storage, no pruning | PASS: SQL/gzip/manifest/storage archive produced | backup-final.log |

All counts are scoped, overlap between runs, and must not be summed with historical262 browser/176 API/83 frontend counts. The suite adds coverage, not exhaustive proof of every invalid-input/role/action combination. Mandatory deployment/document gates below are BLOCKED; unimplemented/unexecuted coverage combinations are NOT RUN, not implied passes.

### New defects and fixes

1. Admin optional email: blank string rejected as invalid email before POST. Validator now accepts empty optional email; API client omits it on create and clears to null on edit. Two unit tests pass. Build2 browser case remains FAIL until manual runtime switch and persistence rerun.
2. User administration audit: create/update/role changes lacked atomic audit rows. User service/controller now record actor/request and safe changed-field/role metadata transactionally, revoke sessions on lock/deactivation, and return409 for duplicate email. Five real-DB source checks pass; HTTP runtime verification BLOCKED until API3 switch.
3. Contract edit: timestamp values assigned to HTML date fields prevent unchanged dates passing date-only validation; edit dialog stays open without useful validation feedback. Source now loads YYYY-MM-DD and renders validation messages. Exact browser regression checks unchanged dates, save, DB value, refresh and search. Build2 FAIL; separate web4 build/runtime verification pending. No claim that source-only fix passed browser acceptance.
4. Deployment safety: restore rejects existing targets rather than terminating/dropping; Docker endpoint must match explicit connection; backup lock is exclusive, credentials excluded from command arguments, archive failure fails the job, pruning is opt-in. Packaging rejects existing destination, excludes private/acceptance artifacts and avoids /MIR. Startup waits on configured database host/port. Node syntax and startup PowerShell parsing pass; Windows package execution remains BLOCKED.

### Mandatory remaining gates

Final checkpoint: web4 production build PASS, ID `uxav64ysWR-7U054xxcIe`, log `build4-web.log`. API3/web4 manual commands: MANUAL_ACCEPTANCE_SWITCH.md. Backup gzip bytes and synthetic archived attachment SHA256 match (`backup-integrity.log`).44 listed Playwright tests include43 named cases plus login setup (`gaps-inventory.log`).

Final health changed after testing: API first503 database-down, then3040 connection refused; web3041 still200/Build2. Direct read-only PostgreSQL connection succeeds and confirms original database/directory (`final-database-read.log`). Latest network evidence `final-health.log`; no agent restart occurred. Operator must restore API readiness before any runtime rerun. These observations do not invalidate completed test evidence but current integrated environment is BLOCKED.

- CLOSED: operator activated the runtime and all three pending regressions pass as recorded above. Prior health503/refused observations below are historical; current readiness200 verified.
- Complete remaining action/invalid-input/role combinations listed in REMAINING_GAPS_2026-12-05.md, notably financial corrections, every attachment owner/download/archive, all stock units, role administration and export value reconciliation. NOT RUN cases are not environment-blocked by default.
- Missing original clarification PDF: provenance/wording cannot be verified. Six original documents retain prior structural verification; README is secondary only. D-09/D-15 remain unresolved; renewal prohibition test verifies current guarded behavior, not client approval of renewal policy.
- Windows packaged offline startup/installation and weekly scheduled backup execution remain BLOCKED/unverified. Unsigned PowerShell policy was not bypassed. Restore rehearsal proves isolated DB restoration and counts, not client disaster recovery, attachment reconciliation, Excel desktop pagination or generated branded PDF fidelity.

Changes remain uncommitted on `fix/client-acceptance-2026-12-04`, HEAD `eb5ed9c`; no push/merge/deploy. Private references, credentials, database dumps and screenshots remain outside Git.

## Historical evidence (preserved)

**Partial acceptance; not production-ready.** Build 2 is active and the reproduced input-reversion defect passed repeated real-browser verification. Full action-by-action client acceptance and deployment gates remain incomplete.

## Verified environment and source control

Branch `fix/client-acceptance-2026-12-04`, HEAD `eb5ed9c`; corrections remain uncommitted. No push, merge, deployment or production database changes. No manually running service restarted by the agent. Originals remain outside Git.

Web Build 2: `8ettXCmwRlqJyiPq6TWoT`, matched against served login HTML and `.next-acceptance-next/BUILD_ID`. API readiness and web login return200 on3040/3041. Database is `itdms_e2e_utf8`, PostgreSQL55448; independently verified UTF8 encoding and server data directory `D:/ITDM-Sale-Management-safe-integration/.reference/acceptance-20261204-pg`. Existing synthetic fixtures retained for targeted regression; these runs are not represented as a fresh empty full-suite run.

## Actual results

| Check | Actual | Evidence |
|---|---|---|
| Fresh UTF8 full API suite | 176/176 PASS,52 files | `.reference/api-tests-utf8-full.log` |
| Strengthened Unicode and original workbook tests | 8/8 PASS | `.reference/utf8-final.log` |
| Latest frontend unit suite | 83/83 PASS,20 files | `.reference/web-tests-search-fix.log` |
| API/Web typecheck | PASS | `.reference/typecheck-search-fix.log` |
| Lint | PASS; latest web build also checks lint | `.reference/lint-latest.log`; `.reference/build-search-fix.log` |
| Separate API/Web production builds | PASS | `.reference/build-api-acceptance-final.log`; `.reference/build-search-fix.log` |
| Build2 backspace regression repeated five times | 6/6 PASS including login | `.reference/build2-backspace.log` |
| Earlier connected browser run | 28 PASS /3 FAIL; two selector failures corrected; input-reversion source fixed | `.reference/browser-resumed.log` |
| PO/LVO persistence rerun | 3/3 PASS including login | `.reference/order-browser.log` |
| Extended inventory/finance/employee/download run | 23 PASS /1 FAIL /4 NOT RUN; old PO fixture missing explicit type | `.reference/extended-browser.log` |
| Corrected inventory fixture rerun | 7/7 PASS including login | `.reference/inventory-rerun.log` |
| Build2 remaining browser scenarios | 262 PASS /1 FAIL /1 SKIPPED; failed PO fixture omitted explicit type | `.reference/build2-remaining.log` |
| Corrected search-hub and expanded PO/LVO mobile rerun | 4/4 PASS including login; formerly failed and skipped cases both pass | `.reference/build2-final.log` |

Counts are per run and overlap; they must not be summed as unique coverage. Original reported325/325 browser baseline has not been re-established as one fresh full-suite run.

## Corrections and evidence limits

Separate PO/LVO list/create/detail/edit workflows, immutable explicit order types, preserved historical null types, category-menu/filter cleanup, employee and global field-aware search, official Return sender/receiver/requester mapping, and additive search indexes/delivery fields are implemented. Browser PO/LVO tests check PostgreSQL rows and line totals, reload, edits and listing separation. Search backspace reversion was reproduced and fixed by replacing per-keystroke server navigation with Next-supported native history updates. The original reported Application error exception was not independently reproduced; its exact original stack trace remains unknown.

## Documents and remaining gates

All six original references were read. PO/LVO original pages were visually inspected; issuance/return originals compared structurally and against generated workbook values/styles. Missing `03_Client_Clarifications_Answered_2026-11-03.pdf` remains BLOCKED; README is secondary only. Generated branded PDF fidelity, Excel desktop opening/visual pagination, Windows packaged offline startup, actual backup/restore, clean Prisma regeneration after Windows DLL release, and complete browser action/invalid-input/RBAC coverage remain open. D-09/D-15 remain unresolved. Tests of existing behavior do not establish new client policy.

See CLIENT_REQUIREMENTS_TRACEABILITY.md, PO_LVO_SEPARATION_REPORT.md, GLOBAL_SEARCH_ACCEPTANCE_REPORT.md, CRUD_FUNCTIONAL_TEST_MATRIX.md, CLIENT_DOCUMENT_VERIFICATION.md and DEFECT_REGISTER_AND_FIXES.md for requirement mapping and prior failure evidence.

## Completed Build2 checkpoint

No failing scenario from this turn remains unresolved after targeted rerun. The fixture fix adds required `orderType: PO`; original relationship assertions remain intact. Build2 backspace repetitions6/6 and final targeted4/4 passed. The broad264 run contains responsive and route smoke checks as well as business cases; it does not establish264 distinct CRUD workflows. Earlier synthetic fixtures were retained, and no services restarted. Full exhaustive client acceptance remains open as listed above. Build identity evidence: `.reference/build2-identity.json`.

## 2026-12-05 environment recovery checkpoint

Services/database unavailable in operator view; agent sees original stopped cluster. Recovery is BLOCKED pending literal-path reconciliation; no replacement initialized. New24-case gap suite typechecks but has not run. Clean Prisma generation and API compilation PASS. See ENVIRONMENT_RECOVERY_AUDIT_2026-12-05.md and REMAINING_GAPS_2026-12-05.md for exact findings, missing scenarios and document provenance blockers. Prior runtime PASS results are historical, not proof of current service availability.
