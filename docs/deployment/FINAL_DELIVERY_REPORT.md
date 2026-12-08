# Windows client release evidence

Release base: 7ef998b5ac7516f5ee22b4c8a5f9b4fbc6742411; branch release/windows-client-2026-12-07. Final source commit is recorded in package RELEASE.json and remote branch verification.

Implemented: fresh-only local setup with private unique admin/runtime credentials; loopback manual startup with readiness/duplicate protection; hidden readiness-aware desktop shortcut; opt-in dedicated-identity service registration; native isolated restore; runtime-allowlist packaging with nested workspace auth exclusion and full SHA256 manifest.

## Observed verification — December 8, 2026

| Check | Result |
| --- | --- |
| API/web production builds | PASS |
| Windows packaging/backup/installer checks | 12 PASS, 0 FAIL |
| API focused unit checks | 21 PASS |
| Web response/search/classification/navigation checks | 24 PASS |
| Official template error checks | 2 PASS |
| Fresh isolated installation | PASS: 21 migrations, unique admin, restricted runtime role; no business seed |
| Browser/API business walkthrough | PASS: login/logout, vendor/contract/PO, LVO 200,000, invoice 250/payment 100/outstanding 150, issuance/return, duplicate protection, fractional inventory, upload, connected search, 16 essential pages |
| Official workbook downloads | PASS: both files parsed and contained the issued/returned asset |
| Backup and isolated restore | PASS: 35 table counts and all attachment hashes matched; restored login, PO read and document download passed |
| Windows services on developer PC | PASS: three isolated services, dedicated virtual identities, automatic startup configuration and dependencies; start/stop/restart and API child crash recovery |
| Service persistence/permissions | PASS: authenticated PO/invoice reads and attachment write/download survived restart and recovery; API credentials readable by API identity, not Web identity |
| Temporary service removal | PASS: all three test services removed after successful verification; databases/folders retained |
| Hidden launcher/shortcut | PASS: separate test shortcut, readiness check and launch invoked; existing desktop shortcut preserved |
| PowerShell policy/provenance | PASS locally under RemoteSigned; reviewed scripts unsigned with no Zone.Identifier; no policy bypass/change or blanket unblock |
| Client PC/reboot/Excel print layout | NOT RUN; client workstation unavailable and reboot not authorized |

The safe manual-stop helper now compares parsed UTC timestamp ticks: PowerShell 7 automatically converts JSON timestamps to DateTime, which previously caused a false process-identity mismatch. Correct stopping was verified on the isolated processes. An initial test-helper virtual-account setup failed because it supplied an empty password; omitting that parameter succeeded. No authentication, finance policy or business logic was weakened.

The source rehearsal evidence is private under .reference and is not packaged or committed. The private package records the final source commit and full manifest. An installed rehearsal directory contains credentials and fixtures and MUST NOT be distributed.

## Remaining delivery gates

Native PostgreSQL requires client IT provisioning; the reviewed NSSM executable is included in the final package. Client IT must approve prerequisites, service identities, archive/script trust and actual workstation installation. Backup schedule, retention, encrypted off-machine destination, recovery ownership and key custody remain client decisions. No backup task was registered, and no reboot or hosted deployment was performed.

Public baseline files requirements/Background and Objective.pdf and requirements/Database structure.pdf still require owner confidentiality review before public release approval; no files were deleted or history rewritten. Existing demo files/databases, generated next-env.d.ts, earlier packages, backups and the legacy desktop shortcut are preserved. Do not distribute the old package containing nested acceptance auth state. Local services were tested only in the isolated installation, not the client environment.
