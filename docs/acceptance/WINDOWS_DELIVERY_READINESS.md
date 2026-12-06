# Windows delivery and release readiness - 2026-12-05

## Latest security/rehearsal update - 2026-12-06

Additional non-admin compiled API startup/recovery smoke PASS on temporary localhost3070 using only restored DB/storage: production validation and CSRF enabled, login and10 attachment hashes verified. Test-owned process stopped; live3040/3041 still200. This is not Windows service registration/reboot or offline package installation. Evidence restored-api-startup.log and post-rehearsal-service-check.log. New full-restore artifact ACLs restricted; existing reference permissions unchanged.

See [consolidated final gates and action plan](SECURITY_AND_WINDOWS_FINAL_GATES_2026-12-06.md). **Production remains BLOCKED; supervised UAT only.** Public GitHub visibility and availability of both baseline requirements PDFs on remote main are confirmed, with matching blob hashes. This is a confirmed confidentiality gate, not merely an unverified review item; no remote change/history rewrite/deletion performed.

Full snapshot restore now PASS:35 tables match full row-content hashes/counts and all10 actual uploaded attachments restore with correct hashes/sizes;0 orphan links and0 unvalidated FKs. Files were collected by authorized API downloads, so correct live scheduler STORAGE_ROOT/concurrent capture remains unverified. Target/storage/evidence retained at `.reference/itdms_restore_full_1796494264347/`.

New backup error/retention suite5/5 PASS; missing requested storage no longer reports success. New finance-read/search privacy/expired-session browser case2/2 including login PASS. Workbook print-number flag defect fixed; API5 HTTP Issuance/Return comparisons2/2 PASS, preserving all checked original styles/layout/settings and DB transaction values; originals contain0 formulas. Excel desktop fidelity is **NOT RUN**.

Non-admin ACL/persistence probe PASS on a NEW directory; package config/data/logs now receive restricted ACLs. Workspace inherited broad access remains unchanged and is unsuitable as production data protection. Scheduler wrapper now validates env/storage and persists logs; task template runs Limited with overlap/time-limit safeguards. Startup/stop receipts prevent blind stale-PID termination. Script parsing passes, but unsigned script execution and real install/reboot/service-account tests remain BLOCKED/NOT RUN. No task named ITDMS-Weekly-Backup found; none registered. Prior evidence below is historical where superseded.

**Suitable for continued supervised UAT on the isolated stack; NOT accepted for production deployment.** This report supersedes older claims of completed Windows installation or automatic retention. No services, scheduled tasks, Windows policies, personal Docker resources or production records were changed.

## Executed evidence

| Check | Result | Evidence under .reference |
|---|---|---|
| Runtime API4 readiness | PASS HTTP200, database up; API has no exposed artifact ID | api4-readiness.log |
| Valid/malformed attachments on API4 | PASS3/3 including login;4 owner types, byte/hash persistence, audit, denied access, seven invalid payload variants | api4-attachments.log |
| New finance checks | PASS correction permission403, draft correction/audit, posted correction403, payment retry one row/ledger entry, overpayment409/no extra ledger, utilized1050, reload | delivery-rerun.log |
| Decimal inventory | PASS4/4 including login; EACH/FEET/KILOGRAM10.75 ->10.50 ->10.75; overissue422 preserves balance | delivery-stock.log |
| Encoding decoder regression | PASS4/4 | document-encoding-unit.log |
| Non-destructive Windows helper guards | PASS4/4: reject missing configuration/personal5433/incomplete build; manifest excludes itself and hashes template fixtures | windows-delivery-guards.log |
| PowerShell syntax | PASS18 scripts parsed; not equivalent to execution | windows-parser-final.log |
| Windows preflight execution | BLOCKED: script not digitally signed under current execution policy | windows-preflight-policy.log |
| Existing isolated restore | Prior PASS35 table counts,0 unvalidated FKs; source/target retained | restore-final.log; itdms_restore_acceptance_1796441129936/evidence.json |
| Existing backup archive integrity | Prior PASS SQL/gzip byte match and synthetic attachment hash | backup-integrity.log |

Six newly named business scenarios have latest PASS evidence across targeted runs. Initial delivery run2 PASS/4 FAIL involved wrong test property names and expectations. Finance rerun2 PASS/3 stock test FAIL; stock-only rerun4 PASS resolves those. Malformed upload initially1 PASS/1 real product FAIL; API4 rerun3 PASS resolves it. Counts include setup and overlap; do not sum as unique coverage. Earlier262-browser/176-API/83-web and Build4 closure evidence remain valid and were not rerun wholesale.

## Confirmed defects corrected

- `document.service.ts` used permissive Buffer base64 decoding, so malformed input stored7 corrupted bytes and returned201. `decode-document-content.ts` now rejects noncanonical/empty encoding with actionable400 before storage; `verify-document-encoding.test.mts` covers binary/text preservation and invalid padding. Real API4 rejection and valid uploads now pass.
- `build-production.ps1` now stops after failed npm install/build, before migrations. Additive migration strategy remains `prisma migrate deploy` after a verified backup; no reset. Search migration needs pg_trgm availability and extension permissions. Current two migrations add indexes/nullable delivery fields, not destructive data operations.
- `run-offline-rehearsal.ps1` and `ensure-rehearsal-database.mjs` no longer default to personal5433, reuse an existing rehearsal DB, default seed credentials or print a password. Explicit matching localhost endpoints, new itdms_deploy_rehearsal_* name and supplied credentials required. Native-command failures stop seed/startup. Only negative guards executed; no new deployment DB initialized.
- Weekly task example now supplies the packaged app root (old default resolved install/scripts to the wrong directory) and does not bypass execution policy. No task registered or triggered.
- Packaging rejects existing output and unsafe nested targets; excludes .reference, acceptance builds, data/storage, credentials/env files, hosted deployment secrets and baseline requirements. Explicit official Issuance/Return workbook paths are required; copied only to ignored delivery data, not Git. Startup checks those paths. Package manifest refuses missing API/web/dependencies/templates and avoids hashing its own previous output. Manifest covers selected critical files, not a complete cryptographic attestation of all dependency bytes.

## Prerequisites and incomplete gates

| Gate | Status | Remaining action |
|---|---|---|
| Exact client Node/PostgreSQL runtime | NOT RUN on client | Current engineering evidence uses Node26.13.1/PostgreSQL17.12; validate organization-supported installed versions on rehearsal machine. Old guide versions are not current certification. |
| Offline installation and complete dependency/native binaries | BLOCKED | Reviewed/signed scripts, fresh release candidate, offline media and separate approved Windows rehearsal required. No internet-disabled startup performed. |
| Full package assembly/startup | BLOCKED | No signed-script execution approval available; synthetic manifest tests are not a built package. Do not package stale standard dist/.next or rebuild over live acceptance artifacts. |
| Services/reboot recovery | NOT RUN | Configure service account, environment loading, automatic PostgreSQL/API/web startup, logs/recovery; reboot only dedicated rehearsal machine with operator approval. Existing NSSM template is illustrative, not a validated installation. |
| Scheduled weekly backup | NOT RUN | Approve schedule/account/ACL, register reviewed signed task and verify task exit/logs without logging secrets. Retention deletion disabled unless explicitly opted in. |
| Full attachment disaster recovery | NOT RUN | Existing rehearsal restored DB and synthetic storage integrity only; restore actual disposable DB+attachment set to a new location and reconcile every link/hash before client gate closure. |
| Official workbooks | PASS structural/hash; desktop BLOCKED | Original hashes unchanged. No Excel.Application registration visible; actual Excel desktop opening/print pagination remains an operator gate. |
| Clarification PDF | BLOCKED | Original03_Client_Clarifications_Answered_2026-11-03.pdf missing; README is not equivalent. |
| D-09 and D-15 | BLOCKED | Client decides invoice-over-order/contract policy and missed-reminder catch-up. Existing behavior is not policy approval. |
| Exhaustive functional matrix | NOT RUN in full | Remaining finance UI correction variants, all role combinations, document owner-level policy, complete export-value reconciliation and applicable edit/validation variants still require acceptance. No document archive action exists in inspected routes; do not invent one. |

## Git and data review

Branch `fix/client-acceptance-2026-12-04`, baselineHEAD `eb5ed9c`. Corrections remain uncommitted. Staging area empty. No push, merge, deploy, reset or history rewrite. Pattern scan inspected802 text files: no private-key/token-pattern candidates; no tracked .reference/.env/database-dump artifacts. This is a limited pattern scan, NOT proof that all history or screenshots contain no sensitive data. Evidence `release-file-audit.json`.

Two baseline tracked documents require confidentiality review: `requirements/Background and Objective.pdf`, `requirements/Database structure.pdf`. Left intact to preserve history; excluded from runtime package. Do not claim all client documents were always outside Git. Newly supplied originals remain outside Git. Review baseline documents/history with owner before any distribution; no unauthorized removal or history rewrite.

## Exact next operator actions

1. Obtain the missing client PDF and decisions D-09/D-15; keep originals outside Git. Have client/operator open the generated Issuance and Return workbooks in Microsoft Excel and sign off pagination/labels/values.
2. Have IT review and sign Windows scripts using the organization's approved certificate/process. Do not use ExecutionPolicy Bypass or change machine policy to conceal this gate.
3. Review source and baseline private-document treatment before creating a release commit. Commands below are read-only and safe now:

```powershell
Set-Location 'D:\ITDM-Sale-Management-safe-integration'
git status --short
git diff --check
git diff --stat
git diff --cached --name-only
node scripts/dev/audit-release-files.mjs
```

Stage only individually reviewed source/test/docs paths, inspect the staged diff, then commit only when authorized. Do not use blanket add, push, merge or archive current HEAD as the delivery: HEAD does not yet contain corrections.

4. After review/commit and IT signing, prepare a fresh candidate directory independent of the live integration workspace. Build there with the acceptance-build variable unset, using its own approved environment. Do not run initialization/seed against the existing acceptance cluster. The packaging command below is prepared, NOT executed; it requires a completed production build in the fresh candidate and an absent output directory:

```powershell
Set-Location 'D:\ITDMS-Release-Candidate'
.\scripts\windows\assemble-offline-package.ps1 `
  -RepoRoot 'D:\ITDMS-Release-Candidate' `
  -PackageRoot 'D:\ITDMS-Delivery-Rehearsal' -SkipBuild `
  -IssuanceTemplatePath 'D:\ITDMS-Client-References\ITDMS_Issuance.xlsx' `
  -ReturnTemplatePath 'D:\ITDMS-Client-References\ITDMS_Return.xlsx'
```

5. Configure `config/api.env` with unique credentials, explicit new rehearsal DB, absolute STORAGE_ROOT/BACKUP_DIR and template paths; `config/web.env.local` must match the intended API port. Restrict config/data ACLs to approved service/operator accounts. Only after these gates, operator executes signed packaged startup on separate ports and records health, login, save/reload/export, offline/reboot and restore results. No command in this report authorizes changing production or restarting current3040/3041/55448 services.
