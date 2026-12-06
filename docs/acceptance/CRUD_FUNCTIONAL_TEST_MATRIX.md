# CRUD functional test matrix - 2026-12-05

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


## Security/recovery closure - 2026-12-06

| Module | Action | Test data | Expected | Actual | PASS/FAIL/BLOCKED | Evidence |
|---|---|---|---|---|---|---|
| Finance/search/session RBAC | Read allowed, mutations denied, private identifiers not inferable, expiry redirects | New security-reader with employees.read/search.read/invoices.read/budgets.read; own SEC employee/invoice |200 reads,403 writes,0 private search hits,0 payment side effects;401 expired session/login redirect | All assertions pass | PASS | security-permission.log (2/2 incl setup) |
| Backup engine | Missing storage/lock/space/DB errors; default retention and archive bytes | New backup-security directories and synthetic file | Nonzero errors, no false success/password output; old marker retained; correct bytes |5/5 checks pass | PASS | backup-security-tests.log |
| Recovery | Restore snapshot DB plus all actual uploaded documents into new targets |35 tables,10 files | All row fingerprints/hash/size/links match | Full table contents and attachments match; no existing target overwritten | PASS | full-restore-security-gate.log; itdms_restore_full_1796494264347/evidence.json |
| Restored runtime | Start separate non-admin API/login/download under production validation | Restored target only, localhost3070 | Health/login200, all10 restored hashes match, live services unaffected | Pass; owned temporary process stopped; live3040/3041 still200 | PASS scoped; service/reboot NOT RUN | restored-api-startup.log; post-rehearsal-service-check.log |
| Official Excel | Compare original full cell styles/labels/dimensions/print setup and transaction values | Latest actual issuance/return fixture | Preserve automatic page numbering and source structure; no invented calculations | Initial API4 numbering-flag failure fixed; API5 both pass; originals0 formulas | PASS structural/value; desktop NOT RUN | official-workbook-api5-gates.log |
| Windows permissions | Restricted new directory and child-process persistence without elevation | Own synthetic ACL probe | Protected inheritance and owner/SYSTEM/Admin only; write/read persists | Probe pass; other-user/service-account runtime not run | PASS scoped / NOT RUN remaining | nonadmin-acl-evidence.json |

See SECURITY_AND_WINDOWS_FINAL_GATES_2026-12-06.md for public-PDF exposure FAIL and blocked production gates. New API5 workbook checks do not supersede the still-unexecuted Microsoft Excel desktop gate. No existing records/volumes deleted; authorized download audit/session entries are expected source writes.

## Latest delivery-gap verification

| Module | Action | Test data | Expected | Actual | PASS/FAIL/BLOCKED | Evidence |
|---|---|---|---|---|---|---|
| Finance | Correct draft, deny users.manage delegate, post, block posted correction, retry payment, reject overpayment, reload | DEL invoice1000->1050, payment250, dedicated USD10000 budget | Linked PO/contract retained; one commitment/payment; no extra ledger after rejection; utilized1050 | API/Prisma/audit and browser detail/reload pass | PASS | delivery-rerun.log |
| Non-assets | Fractional issue/return for EACH/FEET/KILOGRAM and overissue |10.75 stock,0.25 movement, denied100 | Balance10.75 after roundtrip, category null,422 meaningful error on overissue | Real API and independent Prisma assertions pass | PASS | delivery-stock.log |
| Documents | Upload/download for PO,contract,invoice,maintenance; invalid MIME; denied upload/metadata/download | Four synthetic text files and users.manage-only fixture | Exact bytes/SHA256, correct owner links, one upload/download audit per owner;403/422 with no duplicate link | All four owner types pass | PASS | api4-attachments.log |
| Documents | Malformed base64, padding/whitespace, empty content/name, unsupported owner | New isolated DEL order |400/422, useful error,0 document links | API3 originally201/corrupt7-byte file; API4 now rejects all seven variants | PASS fixed | delivery-invalid.log; api4-attachments.log |
| Remaining coverage | Full UI correction/payment variants, every role, export value reconciliation, client archive policies | Not yet exhaustive | Client-signed acceptance | Targeted cases do not cover every action permutation; no document archive endpoint added | NOT RUN / client policies BLOCKED | WINDOWS_DELIVERY_READINESS.md |

No existing fixture data cleaned up or reset. Initial fixture/assertion mistakes resolved without weakening persistence/security assertions; real encoding bug fixed in source then verified on operator-started API4. Per-run setup counts overlap; latest six business scenarios all PASS.

## Build4/API3 targeted closure (latest; supersedes blocked rows below)

| Module | Action | Test data | Expected | Actual | PASS/FAIL/BLOCKED | Evidence |
|---|---|---|---|---|---|---|
| Administration | Browser create without email/edit/deactivate/reload | Unique gap-ui blank-email fixture |201, saved edits, inactive login401 | Browser/API/independent Prisma checks pass | PASS | build4-pending.log |
| Contracts | Unchanged date loading/edit Save/refresh/search/duplicates/invalid dates | Unique GAP-CONTRACT PKR200000 to210000.50 | Date-only fields, persisted value/status, correct search destination,409/422 preserve record | All assertions pass after correcting combined search-link selector | PASS | build4-contract.log |
| Administration audit | HTTP create/update/role removal/session revocation/duplicate | Unique gap-http-audit fixture | Atomic audit with actor/request, safe metadata, saved mutation, no duplicate success log |3 audit rows verified against response request IDs and DB; session401; duplicate409 | PASS | build4-pending.log |

Requested scope3 PASS/0 unresolved FAIL/0 BLOCKED/0 NOT RUN. Initial run3 PASS/1 selector FAIL including setup; contract-only rerun2 PASS including setup. Preserve earlier failure evidence; do not sum overlapping runs. Full client/deployment acceptance remains incomplete. Runtime verification: build4-runtime-verification.log. Exact API binary has no exposed build ID; changed audit behavior verified through HTTP and DB.

## Latest targeted results (supersede pending entries in historical matrix)

| Module | Action | Test data | Expected | Actual | PASS/FAIL/BLOCKED | Evidence |
|---|---|---|---|---|---|---|
| Departments | Required validation/create/duplicate/edit/deactivate/reload/search | GAP timestamp code | One persisted department, duplicate409 | Browser plus independent Prisma assertions pass | PASS | gaps-final.log; acceptance-gaps.spec.ts |
| Maintenance schedules | Create/complete/pause/resume/end; forbidden reactivation | GAP linked PO, completion25.50,60-day reminder | Completion history and quarterly next date persist | DB completion1,record1,nextDue2027-03-05; end terminal409 | PASS | gaps-last.log |
| Software | Create/edit/reload/invalid expiry/renewal guard | GAP license | Edit persists, invalid expiry rejected; unapproved renewal unavailable | DB/422/403 and UI disabled assertions pass | PASS for current guarded behavior | gaps-crud.log |
| Assets/Return | Browser serialized create without category; API issue/return; browser official download | GAP manual code, Gap Return Holder | category null,2 movements, workbook correct | Independent Prisma and ExcelJS code/D21 assertions pass | PASS; Excel desktop NOT RUN | gaps-persist.log |
| Employees/RBAC | Personal-field redaction, UI navigation, forbidden patch/delete | GAP private email, employees.read role | Read allowed, private email absent, mutations denied |200/403, DB unchanged; privileged UI hidden | PASS | gaps-crud.log |
| Sensitive modules |22 anonymous reads;22 reader-denied reads;17 reader-denied creates | Separate restricted fixture account |401/403, forbidden employee absent from DB | All assertions pass after correcting document endpoint | PASS | gaps-final.log; gaps-rbac.log |
| Reports |10 XLSX APIs parsed as workbooks | Existing isolated records | Valid worksheets with rows |10 pass; exhaustive value reconciliation not asserted | PASS structural / NOT RUN exhaustive values | gaps-crud.log |
| Notifications | Own mark-read/reload; foreign recipient denial | Two deterministic GAP events | Own readAt saved; foreign unchanged | Browser and Prisma pass; foreign404 | PASS | gaps-persist.log |
| Administration | Create/edit/deactivate/reload/login denial with email | New gap-ui fixture | Saved state and401 after deactivation | Browser/API/Prisma pass | PASS | gaps-persist.log |
| Administration | Create without optional email | New gap-ui blank-email fixture |201 then persistence | Build2 blocks before POST; source fix/unit2 pass | FAIL observed / BLOCKED runtime fix | gaps-last.log; admin-email-tests.log |
| Administration | Atomic create/update/role audits, failed audit rollback, duplicate email | New audit-acceptance fixtures | Audit and row commit together;409 preserves data |5 source-service/real-DB checks pass | PASS source / BLOCKED HTTP runtime | admin-source-acceptance.log |
| Roles/sessions | Self-escalation denial; admin removes fixture role; session revoked; new session denied | Own GAP reader only |403 selfgrant,401 stale session,403 after relogin,0 active old sessions | All assertions pass; fixture role restored | PASS | gaps-contract-role.log |
| Contracts | Duplicate/invalid dates; browser edit unchanged dates, refresh/search/persistence | GAP PKR200000 to210000.50 |409/422 preserve original; browser edit saves |409/422 pass; edit blocked by timestamp date values; source fix prepared | FAIL observed / BLOCKED runtime fix | gaps-contract-role.log |

43 new named cases:41 pass and2 observed product failures across targeted runs, excluding repeated setup. Status covers only stated assertions. The contract test's search uses Global Search because contract listing has vendor/expiry filters rather than text search. No invented archive/delete transition added.

## Historical matrix

Latest environment note: subsequent final API health503 then connection refused; direct PostgreSQL read succeeds and web200. Runtime reruns BLOCKED until operator restores API and activates fixes. Evidence final-health.log and final-database-read.log. No service action performed by agent.

PASS applies only to the named action and assertions. Page rendering, toast visibility and conditional tests are not equivalent to full CRUD acceptance. References below are under `.reference/` unless a source test is named. All data are synthetic; the current disposable E2E database retains earlier fixtures. Independent Prisma persistence checks are explicitly stated where performed; do not infer them for every legacy browser scenario.

| Module | Action | Test data | Expected | Actual | PASS/FAIL/BLOCKED | Evidence |
|---|---|---|---|---|---|---|
| Authentication | Login, invalid credentials, reload, anonymous redirect | admin.dev and invalid test account | Session persists; invalid/anonymous denied | Browser assertions pass | PASS | auth.spec.ts; build2-remaining.log |
| PO | Create two lines; refresh; edit; separate list; reject wrong route | BROWSER timestamp; PKR200000 | PO type/totals/vendor and edit persist | API201 plus independent Prisma rows and browser checks pass | PASS | client-corrections.spec.ts; order-browser.log; build2-remaining.log |
| LVO | Create two lines; refresh; edit; separate list; reject wrong route | BROWSER timestamp; PKR200000 | LVO type/totals/vendor and edit persist | API201 plus independent Prisma rows and browser checks pass | PASS | client-corrections.spec.ts; order-browser.log; build2-remaining.log |
| Vendors | Create, edit, archive | LC Vendor timestamp | Persisted lifecycle and archived status | Connected browser scenario passes | PASS for named scenario | lifecycle-connected.spec.ts; browser-resumed.log |
| Contracts | Create and link vendor/PO | LC timestamp fixture | Contract and order retain vendor link | Connected browser scenario passes | PASS for named scenario | lifecycle-connected.spec.ts; browser-resumed.log |
| Employees | Create/edit/deactivate; complete profile; safe removal; history prevents removal | LC/E2E timestamp employees | Profile operations persist; linked history preserved | Named browser scenarios pass | PASS for named scenarios | browser-resumed.log; extended-browser.log |
| Departments | Create via API; department custody snapshot | Disposable department/employee fixtures | Assignment snapshot survives transfer | API and browser custody assertions pass | PASS for named assertions; browser department edit pending | asset-custody-d10.spec.ts; build2-remaining.log |
| Serialized assets | Register, issue, return; department history | LC synthetic manual-code asset | Custody and history follow movement | Connected scenario passes; some setup uses existing category API | PASS for named scenario; full no-category browser matrix pending | lifecycle-connected.spec.ts; browser-resumed.log |
| Non-Asset stock | Browser stock entry without category, refresh/detail/list; issue/return/write-off/replenish | Synthetic feet stock100; decimal2.5 | 100 to80 to85 to75 to77.5; no category required | Browser/API checks pass, invalid quantities rejected | PASS for named scenarios | extended-browser.log; inventory-rerun.log |
| Issuance/returns | Movement and controlled workbook values; browser issuance download | Synthetic persisted movement | Correct sender/receiver/date/code; preserved original labels | API workbook comparison and browser issuance download pass | PASS for named checks; browser Return download/Excel desktop pending | utf8-final.log; extended-browser.log |
| Invoices/payments | Create two invoices; post; partial pay; balance; repeat payment | Wave3 disposable order/budget | Correct budget totals and idempotency; payment before posting blocked | Browser/API finance scenarios pass | PASS for named scenarios | wave3-finance-verification.spec.ts; extended-browser.log |
| Annual budgets | Financial-year and allocation creation | LC financial-year fixture | Allocation form saves | Connected scenario passes | PASS for creation; complete browser edit/denied matrix pending | browser-resumed.log |
| Maintenance | Create and complete; required validation | LC maintenance fixture | Record created/completed | Connected scenario passes | PASS for named actions; schedules CRUD pending | browser-resumed.log; build2-remaining.log |
| Software licenses | Create; expiry filtering; required validation | LC license fixture | Saved record and filter behavior | Connected scenario passes | PASS for named actions; renewal/edit matrix pending | browser-resumed.log; build2-remaining.log |
| Documents | Upload linked to PO; required controls | Synthetic attachment | Document linked and visible | Connected upload scenario passes | PASS for upload; all owner types/download/archive pending | browser-resumed.log; build2-remaining.log |
| Notifications | Read/mark-read if present | Disposable generated notifications | Read state updates | Existing conditional scenario passes | PARTIAL: conditional assertion is not comprehensive acceptance | browser-resumed.log |
| Administration/audit | Audit list; anonymous/permission API tests | Disposable admin and restricted users | Authorized events; denied access protected | Browser audit view and API RBAC suites pass | PARTIAL: browser user/role CRUD pending | browser-resumed.log; api-tests-utf8-full.log |
| Global/employee search | USB/backspace repeated; scope/clear; six errors/retry | USB toUS toU toempty; Unicode/punctuation | No reversion or page exception; safe errors | Five repeated runs pass after Build2 fix | PASS for regression; original Application-error stack unknown | build2-backspace.log; build2-remaining.log |
| Reports | Stock ledger API export; PO/LVO filtered register and XLSX content | Synthetic order/stock records | Export agrees with fixture values | Named API/export assertions pass | PARTIAL: exhaustive browser Excel exports pending | extended-browser.log; utf8-final.log |
| All modules | Every action, validation, duplicate, role, persistence and financial-side-effect combination | Isolated fixtures | Complete client acceptance | Not all combinations executed | BLOCKED/incomplete acceptance coverage | Remaining gates in FINAL_ACCEPTANCE_VERIFICATION.md |

Historical failures are retained in DEFECT_REGISTER_AND_FIXES.md and raw logs: initial unusable stale stack; ambiguous error/heading/required-label selectors; old PO fixture without explicit type; Assets input reversion. Selector and fixture corrections preserve assertions. Build2 input reversion regression passed five repetitions. The 264-case run completed262 PASS /1 FAIL /1 SKIPPED; corrected search-hub fixture and dependent UI checks passed in the4/4 targeted rerun. Expanded PO/LVO mobile screens also passed. See FINAL_ACCEPTANCE_VERIFICATION.md for per-run counts; do not sum overlapping runs.

## 2026-12-05 environment recovery checkpoint

Services/database unavailable in operator view; agent sees original stopped cluster. Recovery is BLOCKED pending literal-path reconciliation; no replacement initialized. New24-case gap suite typechecks but has not run. Clean Prisma generation and API compilation PASS. See ENVIRONMENT_RECOVERY_AUDIT_2026-12-05.md and REMAINING_GAPS_2026-12-05.md for exact findings, missing scenarios and document provenance blockers. Prior runtime PASS results are historical, not proof of current service availability.
