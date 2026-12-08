# Client delivery readiness — December 7, 2026

Status: PARTIAL. This is a continuation checkpoint, not client sign-off.

## Recovered baseline
Existing project preserved at branch `fix/live-schema-copy-2026-12-06`, HEAD `5db1ce3`. Previous chat “Correct ITDMS client mismatches” was accessible. Existing uncommitted notification, export, UI error-boundary, API validation and acceptance changes were retained. No push, deployment or production migration performed.

Historical reports record core modules, RBAC, connected workflows, backup restoration and migration rehearsal. These are inherited evidence, not new test passes. The newer NEON_SEVEN_MIGRATION_REHEARSAL_REPORT supersedes older claims that rehearsal was blocked: it records 21 applied migrations and preserved business/RBAC fingerprints, but also three baseline checksum differences. Production compatibility still needs independent verification.

## Personally verified
- VERIFIED PASS: API typecheck, exit 0.
- VERIFIED PASS: API production build, exit 0.
- VERIFIED PASS: 6 focused API test files, 12 tests passed, 0 failed. Includes five offline catch-up/batching tests, all milestones, recipient isolation, deduplication and persisted issuance workbook download.
- VERIFIED PASS: frontend API-response validation, 8 tests passed, 0 failed.
- VERIFIED PASS: official Issuance/Return files exist; SHA256 respectively FFC26C2F62B6FB8539F86B16517EA33BAB458E9C9D73BD7B0ED894DA19CAEDA4 and D1DC5237D54FBD070D4073C340090849069DBA6F3C54FE8942D9552093F7750D match saved original references.
- Notification test database identity verified: loopback 55452, itdms_delivery_notify, repository .reference/delivery-20261206-notify/pg. Restarted this stopped test instance only; no production database touched.

## Notification and Excel reconciliation
The old notification-final.log recorded 11 passes and 2 failures; old typecheck.log also failed. Saved source already contained a subsequent Prisma query-extension correction. Current rerun passes, including 401 records per entity, bounded writes, concurrent inserts/scans, retained history, restart idempotency, UTC boundaries and injected database failures. No new application-code fix was needed in this checkpoint.
Catch-up is implemented, but D-15 in older reports still describes no catch-up. Client approval of final catch-up policy remains unresolved; do not mistake implementation for approval.
Issuance HTTP export passed now. Return HTTP export and desktop Excel print/layout verification were not rerun. Provision approved originals through existing secure template provisioning or explicit ITDMS_ISSUANCE_TEMPLATE_PATH / ITDMS_RETURN_TEMPLATE_PATH on Windows; verify hashes and runtime access. Do not add controlled templates to public Git.

## Five routes and production
| Route | Current evidence/status |
|---|---|
| /vendors | IMPLEMENTED / NOT VERIFIED live; historical missing supplier_code |
| /purchase-orders | IMPLEMENTED / NOT VERIFIED live; historical missing order_type |
| /low-value-orders | IMPLEMENTED / NOT VERIFIED live; same PO API dependency |
| /contracts | IMPLEMENTED / NOT VERIFIED live; historical missing currency |
| /invoices | IMPLEMENTED / NOT VERIFIED live; related PO schema dependency |

Existing local browser evidence is historical. Current guarded browser runner stopped before tests because acceptance PostgreSQL55448 requires credentials (empty-password rejection). No browser assertions or writes occurred. HTTP readiness alone does not establish these workflows.

## Remaining delivery work
BLOCKED: current browser demonstration verification requires the acceptance database credentials and reachable local API/web services, or a newly configured isolated demo stack. Still verify actual list/create/edit/refresh for the five routes, connected invoice/payment/budget and employee/asset/issuance/return paths, PO integrated search, notifications/reports, and a fresh frontend build. Full Windows installation/reboot/UAT and final client sign-off remain unverified. Missing original clarification PDF and finance decision D-09 remain outstanding.

CLIENT APPROVAL REQUIRED: production migration (confirmed target, fresh backup/recovery and reviewed preservation sequence), deployment/push, final client policy decisions. No production action is authorized by this report.

## Git and handover
This checkpoint adds only this report. All pre-existing modified/untracked source, tests and reports remain uncommitted; official workbooks remain ignored. No destructive Git operation performed. Test results above were returned directly by the command runner on December 7 around 00:11–00:13 PKT; older saved failure logs were not overwritten.

Demo sequence to verify next: login/dashboard; vendor-contract-PO/LVO; invoice-payment-budget; employee-asset-issuance-return; PO linked search; notifications/reports. Use clearly identified local fixtures only. Existing core functionality has historical evidence, but a currently reachable complete demonstration has not been established in this checkpoint.

**CLIENT DEMO BLOCKED** — current browser/demo environment verification remains incomplete. This does not mean all implemented modules are broken.

Roman Urdu: Notification ke naye tests aur issuance Excel export pass hain; API build aur typecheck bhi pass hain. Purana kaam mehfooz hai. Live production aur mukammal browser demo abhi verify nahin hue; production migration/deployment ke liye alag ijazat zaroori hai.

## Resumed browser acceptance — December 7, 2026 (supersedes blocked environment status above)

**PARTIAL CLIENT DEMO READY — verified local environment only.** Owner-started API3040/frontend3041 were reused without restart, rebuild, database creation/reset/seed/migration, or production changes. Existing acceptance Admin login succeeded using the repository's established test account. No credentials are included here. Backend build identity dist-acceptance-5 is owner-reported; no build attestation endpoint was available in these checks.

### Actual browser evidence
- VERIFIED PASS: backend readiness, frontend login and frontend API readiness proxy each HTTP200; authenticated browser API responses confirm actual proxy connectivity.
- VERIFIED PASS: 6/6 Playwright cases (one login setup plus five real list tests): vendors, purchase-orders, low-value-orders, contracts and invoices. Each checks actual response data, displayed records or explicit empty state, pagination and refresh; no uncaught page errors. PO/LVO type filters validated.
- VERIFIED PASS: 8/8 connected-suite cases (one login setup plus seven workflow scenarios): vendor create/edit/archive; vendor + contract + PO/two lines; invoice/post/payment; financial-year creation; employee create/edit; asset registration and API issuance/return with browser history; PO search hub.
- Total automated browser runner results: **14 passed, 0 failed**, including two authentication setup cases. These are distinct from the earlier 20 API/frontend unit tests, which were not repeated.
- Seven additional authenticated route smoke checks: dashboard, employees, assets, issuance/returns, asset history, global search and notifications. All rendered the expected heading with no observed page errors or failed API responses. These are smoke checks, not full business assertions.
- Independent invoice persistence: LC-INV-1796584571217, invoice13/PO22; browser reload retains invoice number. API ledger: USD250 invoiced, USD100 paid, USD150 outstanding, PARTIAL, posted commitment USD250. Initial immediate DOM probe was premature; explicit visible-element assertions after load and reload passed.
- Official Return workbook downloaded through the asset page, parsed successfully with ExcelJS and contained the created asset code. Issuance download was not separately exercised in this browser pass (the selector ISSUANCE did not match a row); prior API issuance test remains valid.

### Five previously broken routes
All five are **VERIFIED PASS locally for authenticated list/data/pagination/refresh**. Vendor create/edit and PO/contract/invoice creation also passed the connected suite. Live hosted deployment remains NOT VERIFIED. No blanket claim of all CRUD/permission combinations.

### Workflow limitations and remaining P0 work
The old lifecycle scenario creates a contract but does not link it to the PO: independent API verification found PO22.contractId=null. Therefore the full vendor-contract-PO-invoice-budget chain remains PARTIAL despite the test's title. Before the meeting, explicitly link a new labeled fixture PO to a contract and verify contract consumption, invoice budget utilization and payment balance without double counting. LVO list/type separation passed, but dedicated LVO create/edit and linked finance remain to be tested. Employee/asset writes are fixture-only; issuance/return used authenticated APIs inside the suite, not complete form submission. Financial restricted-role permissions were not rerun. Global Search route and PO hub passed, but complete linked-record coverage was not asserted. Notification rendering passed; read-state persistence/isolation remains historical evidence. Do not present these gaps as verified.

### Exact demonstration path and next action
Use http://127.0.0.1:3041 with the existing authorized acceptance login. Show dashboard, the five populated registers, latest labeled LC fixtures, invoice13 with 250/100/150 ledger, employee/asset history, Return download and PO hub. This is an isolated local demonstration, not deployed production. Next action: close the contract-link/LVO/permission coverage gaps above using disposable fixtures, then rehearse this exact path. Production migration/deployment and Windows workstation acceptance still require their separate gates.

No demonstrated application defect required a source edit in this pass. Only this handover report was updated; existing source changes preserved. Test artifacts: .reference/delivery-browser-20261207 and .reference/delivery-connected-20261207; successful runner output was captured in the chat, not saved as a separate log file.

Roman Urdu: Browser login aur paanchon pehle kharab routes ab local environment mein pass hain. Connected tests bhi pass hue aur invoice balance/Return Excel verify ho gaya. Local partial demo tayyar hai; contract-PO link, LVO creation aur restricted-role checks abhi baqi hain. Production ready ka dawa nahin kiya ja raha.

## Final client-critical verification — authoritative latest status

**READY FOR CLIENT DEMO — LOCAL, scoped to the verified path below.** Production readiness, Windows installation and full client acceptance are separate. No application source changes were needed. Running services and existing changes were preserved; no reset, seed, migration, rebuild, deployment or push occurred.

### P0/P1 outcomes
| Workflow | Status and actual evidence |
|---|---|
| Contract → PO | VERIFIED PASS. Existing disposable vendor32/contract19/PO22 linked through PO Edit form. Contract appears after refresh; invoice13 inherits it. Contract related-orders API returns PO22 and browser grid displays it. Contract financial display shows posted250/paid100/outstanding150. This fixture's contract value is zero, so its over-invoiced warning is expected; D-09 policy remains unapproved. |
| Issuance → Return | VERIFIED PASS for serialized assets. Actual forms exercised on fixture asset14 and then linked asset15. Employee20 selected, receiving department Acceptance IT supplied, issue confirmation submitted. Holder matches employee; status ISSUED; duplicate API issuance rejected409. Return form submitted, status IN_STOCK persists; linked search confirms exactly ISSUE and RETURN for asset15. Empty issue form cannot submit. Serialized quantity is one asset; this does not verify decimal/non-asset quantity forms or a department-only recipient. |
| LVO | VERIFIED PASS. Browser created LVO23, FINAL-LVO-1796584850608, vendor association, two lines PKR150000+50000=200000. Browser edited subject and reloaded; stored type LVO, two lines, total and status unchanged. Explicit type preserved despite amount; no internal approval introduced. |
| Restricted-role security | VERIFIED PASS for existing employee-reader fixture gap-reader-1796547147034. Login succeeds; employees200. Financial, budget, users, roles, assets and global-search GET requests403; invoice/users/roles/issuance POST403. Restricted employee page loads with no Invoices navigation. Financial data cannot leak through these denied endpoints. Full Admin performs tested operations and authorized user-list read. Field-level redaction for a role that can read assets/search is not newly covered; previous evidence remains historical. |
| Integrated search | VERIFIED PASS. PO22 search returns vendor32, contract19, two purchased lines, invoice13, paymentCount1, asset15 and its two movements. Browser Assets, Issuance / returns, Invoices and Budget tabs display these fixtures. Budget5 allocated100000, utilized250, actual paid100, remaining99750; payments not double-counted. Maintenance/software/documents and non-asset stock have no records linked to this fixture; their absence is legitimate, not a missing relationship. |

### Browser execution and defects
Five focused business verification groups above completed. These were standalone Playwright scripts plus authenticated API assertions, not another full test-suite run; do not add them to the prior14 runner count. Initial harness attempts failed on an encoded ellipsis, duplicate heading selector, grid-cell versus link selector, and exact text versus combined labels. Corrected selectors and focused continuations passed. No demonstrated application bug, authentication bypass or RBAC alteration. Existing fixtures retained. No destructive cleanup.

Evidence scripts in ignored .reference: final-contract-check.mjs, final-asset-check.mjs, final-linked-asset-check.mjs, final-lvo-check.mjs, final-lvo-resume.mjs, final-security-search.mjs, final-search-tabs.mjs. Some earlier scripts intentionally retain failed-selector versions; final passing continuation results are recorded in chat and above. final-critical-fixture.json and final-asset-fixture.json identify demo fixtures. These are internal test artifacts, not deployment assets.

### Demonstration order (stop implementation here)
1. Dashboard at http://127.0.0.1:3041 using existing authorized acceptance Admin.
2. Vendor32 → contract19 (LC-C-1796584571217) → related PO22 (LC-PO-1796584571217); show contract link and two lines.
3. LVO23: separate workflow, PKR200000, edited subject Final demo LVO.
4. Invoice13: USD250 invoiced /100 paid /150 outstanding; Budget5 remaining99750.
5. Employee20, asset15 FINAL-LINK-1796584930804: show completed issue/return history and IN_STOCK. Prior official Return download passed. If issuing again during demo, use the same employee and department then return it; never claim the asset is still issued now.
6. Global Search → PO search hub with LC-PO-1796584571217 → Assets, Issuance / returns, Invoices, Budget. Show legitimate empty sections honestly.

No demonstrated P0 blocker remains for this local demo path. Remaining limits: exhaustive role/field matrix, non-asset quantity form coverage, department-only recipient coverage, D-09/D-15 policy sign-off, missing original clarification PDF and desktop Excel printing. Production migration/deployment authorization, fresh production recovery/compatibility checks, hosted verification and Windows installation/reboot/backup/UAT gates remain pending. Do not represent local fixture evidence as production certification.

Roman Urdu: Zaroori local demo path verify ho gaya: contract-PO link, asal issuance/return forms, LVO aur linked search sab chal rahe hain. Restricted reader ko protected APIs par403 milta hai. Koi application code fix zaroori nahin tha. Ab isi verified demo ko dikhayein; production aur Windows installation ki approval/testing alag baqi hai.

## Remaining requirements and Windows preparation — December 7

Owner instruction: PREPARE LOCALLY ONLY; client-PC installation not authorized/available in this session. Preserve demo baseline commit ffb298158e47cfcac069b2c3acde3012d1af03a0. This is not a production-completion claim.

| Requirement group | Current classification | Evidence / exact remaining work |
|---|---|---|
| Dashboard, employees/departments, vendors | VERIFIED COMPLETE for named demo cases; IMPLEMENTED BUT NOT VERIFIED for exhaustive variants | Prior authenticated browser evidence; full validation/role matrix remains |
| Explicit PO/LVO, contract linkage | VERIFIED COMPLETE for accepted demo path | Dedicated type, totals, edit/reload and reverse contract grid verified |
| Invoices/payments/budgets | VERIFIED COMPLETE for named ledger path; BLOCKED BY CLIENT DECISION for D-09 | 250 invoiced/100 paid/150 outstanding; budget99750; over-invoice override policy unsigned |
| Serialized assets/custody/history | VERIFIED COMPLETE for named employee+department path | Real forms, duplicate409, return and linked history; department-only variations unverified |
| Non-asset stock | VERIFIED COMPLETE for API quantity scenarios; IMPLEMENTED BUT NOT VERIFIED for full browser matrix | NEW3/3 EACH/FEET/KILOGRAM scenarios:10.75 issue0.25 return0.25 replenish2 write-off1 =>11.75;5 movements including initial receipt; replay idempotent, duplicate code409, negative/overissue/overreturn/over-write-off rejected. No new business rule implemented |
| Global Search | VERIFIED COMPLETE for tested PO graph; IMPLEMENTED BUT NOT VERIFIED for remaining linked fixtures | Vendor/contract/lines/invoice/payment/budget/asset/movements pass; maintenance/license/document-linked search still needs dedicated fixtures |
| Maintenance/software | IMPLEMENTED BUT NOT VERIFIED in this continuation | Historical coverage only; renewals/policy decisions retain existing restrictions |
| Documents/official forms/Excel reports | IMPLEMENTED BUT NOT VERIFIED for exhaustive layouts/values | Official hashes and focused download passes; Excel desktop print and full report catalog/value/RBAC checks pending |
| Auth/custom RBAC/audit | IMPLEMENTED BUT NOT VERIFIED for complete matrix | Admin and employee-reader pass; IT Staff, finance/custom-role field-level search/export matrix remains |
| Expiry/offline catch-up | VERIFIED COMPLETE engineering tests; BLOCKED BY CLIENT DECISION D-15 |12 focused API tests include bounded401-record scans and idempotence; user sign-off remains distinct |
| Backup/restore | PENDING DEPLOYMENT/UAT | Historical full35-table/10-attachment recovery and failure tests; actual client task schedule/storage/off-machine retention/reboot restore not run |
| Windows standalone | INCOMPLETE / PENDING DEPLOYMENT/UAT | Source package/service corrections below; assembly and real installation not executed |
| Hosted production | PENDING DEPLOYMENT/UAT | Current target/migration state not freshly inspected; no production credentials/target selected, and no production action authorized. Do not reuse historical seven-pending assumption |
| Original clarification, role/auth/report/backup policies | BLOCKED BY CLIENT DECISION | Missing original clarification PDF; final matrix, SSO decision, official layout acceptance, backup responsibilities remain |

### New safe changes and checks
- Fixed assembly exclusions for web acceptance5, API live-corrections and root acceptance output.
- Reworked preview-only NSSM recipe: protected env files, correct hoisted Next executable, both working directories, automatic start/dependencies, failure restart and bounded log rotation; explicit least-privilege service-account instructions. It installs nothing.
- Production env examples now use package config paths, loopback API binding, explicit approved workbook/backup paths and Asia/Karachi; secret generation guidance uses cryptographic randomness. No real secrets added.
- Expanded existing WINDOWS_PRODUCTION_HANDOVER.md with runtime selection, configuration/ACL/firewall, isolated build/assembly, service/startup/reboot and restore checklists. Current official Node/PostgreSQL sources linked there; workstation support still requires actual validation.
- Windows guard/manifest tests4 PASS/0 FAIL. All PowerShell scripts parse with0 errors. Preflight and preview execution each BLOCKED by unsigned Internet-zone files under RemoteSigned; no trust/policy bypass attempted. The prior blanket assumption that RemoteSigned removed the signing blocker was disproven by actual execution.
- Non-asset API scenarios3 PASS/0 FAIL, script .reference/remaining-stock-check.mjs; new disposable acceptance stock only. No application service restart, migrations, reseed, destructive cleanup or production changes.

### Remaining release blockers and next work
Package source is improved but a complete offline package has NOT been assembled or boot-tested. IT trust/signing review is required before running the downloaded PowerShell scripts. Next: approve script trust/signing, build in an independent candidate with supported runtime, assemble with original workbook hashes, verify package exclusions and startup on separate ports, then complete remaining role/export/search fixtures. Client-PC installation/reboot/UAT and hosted production preflight remain separate later gates. No new commit/push performed; edits remain reviewable on the current branch. Existing next-env.d.ts generated change preserved.

Local status remains READY FOR CLIENT DEMO (previous verified scope); full delivery remains PARTIAL / PENDING DEPLOYMENT/UAT.

Roman Urdu: Non-asset stock ke teen units aur duplicate/negative-stock checks pass hain. Windows packaging aur service configuration ki kamiyaan source mein theek ki hain. Package install/reboot abhi verify nahin hua; signed/trusted scripts aur baad mein client-PC UAT zaroori hai. Production ko touch nahin kiya.

## Final local Windows package — December 7 (latest)

Package assembled: YES, D:\ITDMS-Windows-Package-20261207. Fresh API and frontend production builds PASS inside this separate package. Web BUILD_ID mD5l-P49qnZCB3gBGBjqV. Existing demo remained running and3040 readiness/3041 login both200 after checks. This is a local engineering candidate, not client-PC acceptance or production configuration.

RemoteSigned blocker resolved: YES for three individually reviewed files only: assemble-offline-package.ps1, preflight-check.ps1 and nssm-services.example.ps1. Effective CurrentUser RemoteSigned; MachinePolicy/UserPolicy/Process/LocalMachine Undefined. Scripts were NotSigned with ZoneId3 inherited from the December3 downloaded ZIP. Individually authorized Unblock-File removed that metadata; content SHA256 unchanged and recorded in ignored .reference/windows-reviewed-trust.json. No execution-policy change, directory-wide unblock or invented signature. Preflight and service-command preview now execute. Other scripts retain their trust state and need the same review or legitimate organizational signing before client execution.

Assembly exposed two real defects: relative nested exclusions were ineffective; bare storage/data exclusions also omitted source/dependency resources. Exclusions now resolve exact repository paths. Initial candidate was NOT delivered: accidentally copied acceptance artifacts/auth/free-tier files were moved to D:\ITDMS-Package-Quarantine-20261207 (retain privately, DO NOT DISTRIBUTE), omitted source/dependency resources restored, and package rebuilt. Automated Robocopy fixture verifies exclusions while retaining source storage/dependency data.5/5 Windows guard/manifest/exclusion tests pass. Initial build failures are explained by those packaging defects; final API/web builds pass.

Manifest: app/deploy/windows/PACKAGE-MANIFEST.json regenerated; all1374 listed SHA256 entries verified. Both approved XLSX hashes match originals. Manifest scope remains selected runtime/configuration/scripts/templates, not every dependency byte or a signed supply-chain attestation. Candidate exclusion inventory passes (.reference/.git/requirements/private auth/hosted secrets/acceptance builds absent). No real config/api.env or client credentials supplied; only placeholder examples. Source archive is not a substitute for private data backups.

Local execution: packaged API + web + same-origin readiness proxy PASS through two startup/shutdown cycles on3074/3075 using own child process handles, restored isolated database on55452, fresh in-memory session secret, scheduler disabled. NOT a Windows service/control-manager test; packaged start/stop PowerShell helpers and actual reboot remain unverified. Existing notification catch-up tests previously passed; not repeated because notification source did not change.

Recovery: PG18 dump of disposable notification test DB restored into NEW itdms_package_restore_1796613209321 with35 table counts matching. Packaged backup-itdms.mjs produced SQL/gzip/storage archive; its SQL restored with ON_ERROR_STOP into NEW itdms_package_sql_restore_1796613388031. Synthetic attachment extracted byte-identically (SHA25629a95b44ced0d09cb7622f43e4842dc96fa0762a3162c79470e9b3e1337e24de). These are local test databases, not demo55448 or production. This run validates counts and a synthetic attachment; it is not complete live-business fingerprint recovery. Prior fuller restore evidence remains historical.

Automatic startup readiness: configuration PREPARED, not installed/verified. Client IT must supply an approved NSSM binary, exact PostgreSQL service identity, dedicated least-privilege accounts, ACLs and approved secrets; review/sign or individually trust each required script; configure actual OS firewall/TLS/schedule; validate Windows service recovery, DB reconnect, client reboot and UAT. No service/task registered. PostgreSQL18 tools used explicitly for PG18 restores; PATH's PG17 tools are not valid dump substitutes for PG18.

Safe recovery/uninstall: before an authorized upgrade/removal, take and restore-verify DB+storage backup, record versions/config and maintenance window, stop only identified ITDMS services, remove only approved ITDMS service/task registrations, preserve data/config/backups and prior application version. Do not delete PostgreSQL clusters, reset schemas, uninstall shared runtimes or rollback over new business writes. Authorize any cutover separately. No automated destructive uninstaller is supplied.

Evidence retained privately under .reference/package-*.mjs/json and package-backup-20261207; prototype trust/quarantine handling is machine-local and not represented as Git content. Remaining critical gates: service-account install/reboot, approved real config/data/backup schedule and actual client-PC acceptance. Hosted deployment remains separately unverified and unauthorized. Local demonstration remains READY; full installation remains PENDING UAT.

## Release-critical backup hardening — December 7

New verified fixes (source only; assembled package intentionally unchanged):
- Explicit backup EnvFile clears inherited backup target/options before parsing. A file missing DATABASE_URL now fails instead of backing up an inherited database. It honors attachment inclusion, pruning and minimum-space settings. Attachment inclusion specified in the file validates storage before running.
- Weekly registration now requires an approved Day, HH:mm Time and ExpectedTimeZoneId; host timezone must match. Preview stays non-mutating. No Sunday02:00 schedule is silently selected. No task was registered.
-5/5 focused executable PowerShell-wrapper tests PASS: missing database fail-closed; config attachment flag and cleared inherited pruning; missing storage rejection; missing schedule rejection before registration; preview without registration. Tests used synthetic directories/fake backup command, no database writes or backup deletion. Two exact reviewed scripts were individually unblocked under existing RemoteSigned; hashes recorded privately. No global trust/policy change.

Windows service readiness remains prepared, not installed. Existing recipe supplies config files, correct working directories, dependencies, automatic start, restart delay and rotating logs. Client IT must verify PostgreSQL service identity/automatic startup, dedicate least-privilege API/web/backup accounts, grant config-read/app-execute/data-log-write permissions, protect secrets, register approved services/tasks, and observe actual crash/restart/database-reconnect/reboot behavior. The reviewed local service query returned no matching ITDMS/PostgreSQL services; terminal processes are not service acceptance. No registration or reboot performed.

Backup operational procedure: approve day/time/Windows timezone first, preview task invocation, verify pg_dump major compatibility and explicit env paths, then register only with authorization. Monitor Task Scheduler LastTaskResult and timestamped backup logs; a successful task must have a fresh backup_complete and matching SQL/storage manifest. Investigate nonzero exits/missing archives immediately; do not remove locks without confirming the owner has stopped. Restore only into a fresh approved isolated target; verify business content and attachment hashes before cutover. Existing local restore evidence remains intact. SQL/gzip/tar archives are NOT encryption. Off-machine encrypted storage, destination, encryption key custody, retention, alert owner and RPO/RTO remain BLOCKED BY CLIENT DECISION; no external-copy/encryption process is claimed implemented.

Remaining business/security work is unchanged: full custom-role/IT Staff/financial redaction and export matrix, dedicated maintenance/software/document search fixtures, PO/LVO export comparison with controlled client samples, comprehensive audit/negative variants. Named core workflows and stock scenarios already passed; no redundant business-suite run in this pass. D-09 over-invoice and D-15 catch-up approval remain separate from working implementation. Official workbook files are restored and both browser downloads pass; older missing-template statements are historical.

Production release checklist (NOT executed): independently confirm current Neon production branch/endpoint/database against the running API; run read-only history/checksum/schema inspection with approved credentials; establish current pending count (do NOT assume seven); confirm deployed API/frontend SHA and schema compatibility; take a fresh recovery-point backup and verify restore/attachment consistency; review historical-preservation exception and baseline checksum discrepancies; confirm recovery owner/window, all writers and rollback/cutover plan; obtain separate migration and deployment approvals; only then execute controlled release and authenticated live smoke. Current production status remains UNVERIFIED because this session has no confirmed read-only production target/credentials. Isolated historical rehearsal does not close that gate.

Local demo remains READY. Actual client-PC install/reboot/UAT and production release remain PENDING. These backup fixes require a later reviewed package refresh/new manifest; D:\ITDMS-Windows-Package-20261207 is preserved byte-for-byte by this pass. No automatic push/merge/deploy.

## December 8, 2026 — isolated Windows client delivery completion

See [FINAL_DELIVERY_REPORT.md](../deployment/FINAL_DELIVERY_REPORT.md) and [INSTALL_CLIENT_WINDOWS.md](../deployment/INSTALL_CLIENT_WINDOWS.md) for the final standalone procedure and observed evidence. Fresh initialization, browser walkthrough, official exports, 35-table/attachment restore comparison, and three isolated virtual-account services passed. Service start/stop/restart, API child crash recovery and record/file persistence passed; temporary services were removed afterwards. No reboot, client-PC installation, production database change or hosted deployment was performed. Existing demo, packages, backups and legacy desktop shortcut remain preserved. Actual client UAT, PostgreSQL prerequisites, backup policy approval and baseline requirements PDF confidentiality review remain release gates. The dedicated release branch is release/windows-client-2026-12-07; the new private package records its exact final commit.
