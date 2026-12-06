# Final Windows/security gates - 2026-12-06

**Recommendation: supervised UAT only; production release is BLOCKED.** New functional regressions and isolated recovery checks pass. Public reference-document exposure, signed Windows installation/reboot, scheduled-backup execution and client approvals remain open. Prior API4 attachments3/3, six business scenarios, earlier262 browser results and restore evidence are preserved; no full suite rerun.

## 1. Repository confidentiality - confirmed exposure

Read both tracked PDFs and their metadata, inspected their path history, queried GitHub repository metadata and fetched the files from remote `main` read-only. The repository is **public**, and both remote blob hashes exactly match the local tracked files:

| Path | Remote main blob SHA | History |
|---|---|---|
| requirements/Background and Objective.pdf |4922dedb683f12eeaf9289425866362d4c181c95 | Added in607d793,2026-11-03; no later path changes found |
| requirements/Database structure.pdf |1b6bdbd87777eaaa48f1a33a275e6ab423fafaf5 | Added in607d793,2026-11-03; no later path changes found |

Both documents are four pages. They disclose internal system requirements/workflows, proposed tables/relationships and a named author's metadata with creation timestamps. No actual employee contact records, populated invoice/payment data or credentials were found in their extracted text. Personal author details are deliberately not duplicated in this report. Public availability is confirmed; whether anyone downloaded/copied them is unknown. Evidence: `.reference/pdf-remote-exposure.json`, `.reference/pdf-history-audit.log`; GitHub connector read-only repository/file responses.

**Confidentiality gate: FAIL pending owner disposition.** No files were deleted, no Git history rewritten, and no remote setting changed. Runtime packaging already excludes requirements, but that does not remove existing public history or copies.

Safe remediation plan requiring owner authorization:

1. Owner decides whether these internal documents were authorized for publication. Until confirmed, pause publication/distribution. If not authorized, owner can approve making the repository private: GitHub repository **Settings → General → Danger Zone → Change visibility → Make private**. This does not retrieve prior clones/caches.
2. Preserve originals in controlled storage and a restricted offline repository backup. Decide whether an ordinary tracked-file removal plus ignore rules is sufficient or coordinated history removal is required. A normal deletion commit does not erase older blobs.
3. Any history rewrite/force push, cleanup of PR refs/caches or remote privacy change requires separate explicit approval and collaborator coordination. No such operation is part of this execution.
4. No credential leak was established by these PDFs; credential rotation should follow actual credential findings, not an invented incident.

Current staging is empty. Tracked/untracked text scan found no tested private-key/token-pattern candidates and no new PDF/XLSX/database-dump/attachment paths in Git status. `.reference` restore databases/dumps/archives/logs are ignored, verified with `git check-ignore`. Baseline screenshot/history contents have NOT been exhaustively inspected; pattern scanning is not proof of secret-free history. `release-file-audit.json` records the exact scan count and limits.

## 2. Newly executed checks

| Check | Result | Evidence under .reference |
|---|---|---|
| Backup failure/retention tests |5/5 PASS: missing storage, occupied lock, low disk, DB failure without password disclosure, two successful backups retaining old sets and exact archive bytes | backup-security-tests.log |
| Read-only finance/search and expired-session browser scenario |2/2 PASS including login: financial reads200, writes403, private email/CNIC not searchable without permission, authorized employee found, no payment side effect, expired session401/browser login redirect | security-permission.log |
| Full database + actual uploaded attachments restore |PASS:35 table content hashes/counts match;10 attachments match SHA256/size;0 orphan links;0 unvalidated FKs | full-restore-security-gate.log; itdms_restore_full_1796494264347/evidence.json |
| Restored API startup without elevation |PASS: separate loopback3070, production validation/CSRF enabled, health/login and all10 restored downloads match; only owned temporary process stopped | restored-api-startup.log; itdms_restore_full_1796494264347/api-smoke-evidence.json; post-rehearsal-service-check.log |
| Official Issuance/Return source checks |2/2 PASS after numbering fix | official-workbook-source-gates.log |
| Official Issuance/Return HTTP checks on operator-started API5 |2/2 PASS | official-workbook-api5-gates.log; official-workbook-http-gates.json |
| Non-admin file/ACL probe |PASS: current token non-admin, new disposable directory protected from inheritance, exactly owner/SYSTEM/Administrators rules, child process re-read succeeds | nonadmin-acl-evidence.json |
| Windows script parsing |18 scripts PASS; execution not implied | windows-security-parser.log |
| API5 compilation/API lint/API+Web typecheck |PASS | build5-api.log; security-gates-api-lint.log; final-security-typecheck.log |

Counts overlap where source and HTTP check the same workbook; do not combine them with earlier runs as unique coverage. Initial workbook HTTP comparison failed on one print-setting difference and stopped before Return; both now pass after operator API5 switch. Initial API5 compile found a missing upstream TypeScript declaration for the parsed flag; an explicitly typed intersection fixed it and compilation passed. No test assertions weakened or failures skipped.

## 3. Genuine defects corrected

- **Backup success with missing attachments:** `ITDMS_BACKUP_INCLUDE_STORAGE=1` plus a nonexistent directory returned backup_complete with0 files. Reproduced against acceptance (`backup-missing-storage-reproduction.log`). `scripts/backup-itdms.mjs` now requires an explicit existing directory before dumping, reports storage-archive failure as backup_failed/nonzero and retains old sets by default. Five regression checks pass. Existing backups/data preserved; own transient lock files are released normally.
- **Workbook print setting changed:** ExcelJS writer derives useFirstPageNumber from firstPageNumber instead of the actual flag. Original false became true. Exporter omits the unused default page number when automatic numbering is requested; parser restores the original default1/false. All original print settings now match. Changed `apps/api/src/modules/asset-movements/asset-movement-official-export.ts`; real source/HTTP comparisons pass.
- **Scheduler diagnostics/configuration:** wrapper now rejects a missing explicitly requested env file instead of silently using inherited settings, validates required storage and writes per-run logs under BACKUP_DIR/logs. Task template uses Limited rather than Highest privileges, ignores overlapping instances and has a two-hour limit. No task registered/executed; signed wrapper runtime remains BLOCKED.
- **Package permissions:** observed workspace inheritance grants Authenticated Users Modify and Users read access. That is unsuitable as a production secrets/data ACL. New package config/data/logs now get explicit owner/SYSTEM/Administrators ACLs. Existing acceptance/reference directories were NOT repermissioned. Non-admin probe on a NEW directory passes; real service-account and other-user isolation still NOT RUN.
- **Stale PID stop risk:** stop helper previously killed a PID without verifying process identity. Startup now writes a start-time/absolute-entry receipt, and stop refuses missing/mismatched receipts or recycled PIDs. Arguments quote absolute paths for spaces. Only static parsing/review executed; no service was stopped to test it.

## 4. Recovery readiness and limitations

New target: `itdms_restore_full_1796494264347`; new storage: `.reference/itdms_restore_full_1796494264347/restored-storage`. No existing target overwritten/dropped. Full row-content SHA256 plus counts match all35 snapshot tables. Every one of10 stored documents has restored bytes matching the database hash/size; links and constraints checked. Dump/archive hashes recorded; all evidence retained.

Source database directory independently verified. Database uses an exported read-only repeatable-read snapshot. Uploaded bytes were obtained through authenticated API downloads because live storage was not visible at the expected agent paths. This creates ordinary login/download session/audit rows after the snapshot; business records are unchanged. No direct source-storage changes. This proves recovery of the current uploaded records, but does NOT prove the deployed scheduler points at the correct live filesystem root, captures concurrent filesystem changes safely, or meets an unapproved RPO/RTO.

Additional compiled API5 process started on127.0.0.1:3070 against ONLY this restored database/storage under the non-admin account. Production environment validation and CSRF stayed enabled; reminder scheduling was disabled only for this recovery smoke, not in live services. Health, restored login and10 attachment downloads passed. Normal session/download audit writes went to restored DB. The test stopped only its owned temporary process;3070 then refused connections while live3040/3041 remained200. This closes restored API serving/non-admin execution for the tested runtime, not packaged frontend, Windows service registration, installation or reboot. The NEW full-restore artifact directory was also restricted to owner/SYSTEM/Administrators; existing reference/acceptance permissions remain unchanged (`full-restore-acl.json`).

Weekly task query found no `ITDMS-Weekly-Backup` task. Backup engine execution/error/retention tests pass; actual Task Scheduler execution is **NOT RUN**, registration is not authorized. The existing Windows script execution gate remains: unsigned script rejected under host policy (observed policy RemoteSigned). Policy/signatures were not bypassed or changed.

## 5. Client/Excel gates

Both originals have25 rows/4 columns, matching merges/labels/styles/widths/heights/page setup after export. Neither contains formula cells; there are no original Excel calculations to invent. Generated item names, manual asset codes, transaction dates and sender/receiver values match actual database movements. Original Return issuance-related printed wording remains unchanged. **Microsoft Excel desktop layout/printing: NOT RUN.** Excel.Application registration was not found in the inspected environment; that is not a visual fidelity test.

Original03_Client_Clarifications_Answered_2026-11-03.pdf remains missing; README is secondary. Exact wording/signatures/provenance cannot pass. Latest user requirements remain implementation authority.

- **D-09:** client must choose whether cumulative posted invoices exceeding PO total or contract value are blocked, warned, or require an explicit override; define authorized override roles/reason/audit and currency/FX/tax comparison basis. Existing warning behavior is an implementation default, not approval. See docs/handoff/DECISION_REGISTER.md.
- **D-15:** client must choose whether expiry milestones missed while the PC is off are back-filled on restart, which missed milestone(s), stale/expired cutoff, recipients and duplicate handling. Existing exact milestones do not back-fill; maintenance lead-window behavior differs. No new catch-up policy implemented.
- The preliminary requirements/reference/DECISION_REGISTER.md reuses D09/D15 for different early topics. The current D-09/D-15 meanings above follow the user's explicit latest request and handoff register, not those superseded identifiers.

## 6. One remaining action plan

1. **Owner: confidentiality disposition first.** Approve continued public availability or authorize privacy/removal/history remediation as described above. Review current ignored reference/dump storage access on shared machines; do not inherit broad drive permissions for production config/data.
2. **Client: provide original clarification PDF and D-09/D-15 decisions.** Perform Excel desktop opening/printing of both generated forms; record labels, margins, pagination and values. This is NOT RUN, not an inferred pass.
3. **IT: review/sign Windows scripts under existing organizational policy.** Do not use ExecutionPolicy Bypass. Then assemble/build in a fresh candidate folder independent of the live workspace, provision approved service-account ACLs and unique secrets. Existing commands in WINDOWS_DELIVERY_READINESS.md remain preparation-only. New helper receipt/ACL changes need signed execution on that candidate.
4. **Isolated Windows rehearsal only:** verify startup without elevation, configured ports/proxy, official templates, persistent storage, log failures and same records after process restart. Then reboot the dedicated rehearsal machine manually with approval; never reboot this live acceptance host. After reboot, use read-only checks below with the rehearsal's chosen service names/ports:

```powershell
Get-Service -Name 'ITDMS-API','ITDMS-Web' -ErrorAction Continue
Invoke-RestMethod 'http://127.0.0.1:3010/api/v1/health/ready'
Invoke-WebRequest 'http://127.0.0.1:3012/login' -UseBasicParsing
Get-ScheduledTask -TaskName 'ITDMS-Weekly-Backup'
Get-ScheduledTaskInfo -TaskName 'ITDMS-Weekly-Backup'
Get-ChildItem 'D:\ITDMS-Delivery-Rehearsal\data\backups\logs'
Get-AuthenticodeSignature 'D:\ITDMS-Delivery-Rehearsal\install\scripts\run-scheduled-backup.ps1'
```

Only after approved registration, operator triggers the task on the disposable rehearsal instance and verifies LastTaskResult0, backup_complete, preserved old sets and restored DB/files. No command here authorizes registration, restart or production changes on the current host.

5. **Local Git handoff after confidentiality review:** branch fix/client-acceptance-2026-12-04, HEADeb5ed9c; all fixes remain uncommitted and staging empty. Preserve original refs outside Git; inspect diffs and stage individually reviewed source/test/docs. Suggested logical commits: business corrections/additive migrations; security/export/Windows/backup fixes and tests; evidence reports. Do not use blanket add, archive staleHEAD as delivery, delete originals, rewrite history, push or merge automatically. Public exposure is not fixed by making new local commits.

Remaining full action/role matrix, financial UI variants, attachment owner-level policy and exhaustive Excel report-value reconciliation are NOT RUN comprehensively. This execution closes named gaps, not all possible acceptance combinations. Final production decision remains BLOCKED; supervised UAT may continue with these limitations disclosed.
