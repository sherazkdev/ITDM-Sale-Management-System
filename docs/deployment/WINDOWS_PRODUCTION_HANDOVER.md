# Windows Production Handover (ITDMS)

**Audience:** Client IT and ITDMS engineering  
**Status:** Engineering handover pack — **not client acceptance**

## 1. What is delivered

- Browser-based ITDMS (existing Next.js + Express stack — **not** a desktop wrapper app)  
- Operational Excel exports (`NON-OFFICIAL-D12` until client templates)  
- Local document storage and weekly backup scripts  
- RBAC and session security unchanged  

## 2. Production layout

```
C:\ITDMS\
  app\           Application binaries (replace on upgrade; do not delete data\)
  config\        api.env, web.env.local (restricted ACL)
  data\
    storage\     Uploaded files (STORAGE_ROOT)
    backups\     Rotated SQL/manifest sets
  logs\          Service and script logs (no secrets in logs by policy)
  install\       Copied scripts from release
```

## 3. URLs (standalone)

| Service | Default URL |
|---------|-------------|
| Web UI | http://127.0.0.1:3011 |
| API health | http://127.0.0.1:3000/api/v1/health/ready |

Rehearsal used ports **3010/3012** to avoid dev conflicts — production template uses **3000/3011** unless IT changes consistently in env and firewall rules.

## 4. Credentials custody

- One initial full-access user (**D01** matrix pending)  
- No default passwords in repository  
- `SESSION_SECRET` and DB password stored in client secret store  

## 5. Operations

| Task | Reference |
|------|-----------|
| Start/stop (manual) | `scripts/windows/start-itdms-production.ps1`, `stop-itdms-production.ps1` |
| Services | `deploy/windows/nssm-services.example.ps1` |
| Weekly backup | `scripts/windows/run-scheduled-backup.ps1`, `register-weekly-backup.example.ps1` |
| Restore | `WINDOWS_BACKUP_RESTORE_RUNBOOK.md` |
| Reports verify | `scripts/windows/verify-wave5-report-exports.mjs` |

## 6. Known limitations (client-dependent)

- Official PDF/Excel company layouts (**D12**)  
- Budget `remainingUsd` provisional semantics  
- Non-asset quantity consumption (**D09**)  
- LAN/domain/AD (**D02**) — separate security review before exposure  

## 7. Support contacts

*(Fill at handover — not in repo.)*

## 8. Evidence bundle

- `WAVE6_OFFLINE_INSTALLATION_REHEARSAL.md`  
- `WINDOWS_DEPLOYMENT_READINESS_REPORT.md`  
- Git commits for Wave 5–6 (local; push per client policy)  

**Production-ready:** **NO** until UAT and blocker closure in `PRE_DEPLOYMENT_GAP_LIST.md`.

## December 7 local preparation update (supersedes conflicting older instructions)

Owner authorized local preparation only. Verified source baseline is ffb298158e47cfcac069b2c3acde3012d1af03a0. The local demo remains running separately at3040/3041/55448. No service registration, reboot, production access or package installation was performed.

### Runtime and installation checklist
- Candidate platform: organization-supported Windows x64 workstation; actual edition/build and client hardware are NOT CERTIFIED until tested. Use an actively supported Node LTS with --env-file support; validate the exact selected version with locked dependencies in a fresh candidate. Current demo uses Node26.13.1, not a universal compatibility guarantee. Official references: https://nodejs.org/en/about/previous-releases and https://nodejs.org/en/download/.
- PostgreSQL: select a supported Windows x64 installer and record server/client versions; include psql, pg_dump and pg_restore in the approved service/task PATH. The EDB platform table lists tested server platforms, not proof of this particular workstation: https://www.postgresql.org/download/windows/. pg_dump must support the target server version. pg_trgm and migration-owner rights are required for the reviewed schema installation.
- Build only in a fresh release candidate outside the running workspace. Do not use npm ci/build on the live acceptance installation. Use the lockfile, unset ITDMS_ACCEPTANCE_BUILD and require both API dist/index.js and web .next/BUILD_ID. Record commit, Node/npm/PostgreSQL versions and template hashes.
- Assemble only to a new empty package directory with explicit approved original workbook paths. Updated exclusions omit web acceptance5, API live-corrections and root dist-acceptance artifacts. The existing assembly script remains the entry point; it refuses an existing output directory. Complete package assembly has NOT run.
- Copy env.api.production.example to package config/api.env and env.web.production.example to config/web.env.local. Replace ALL placeholders privately. Required: NODE_ENV=production, PORT/HOST, DATABASE_URL, unique cryptographic SESSION_SECRET, absolute STORAGE_ROOT and both template paths; configure BACKUP_DIR, attachment capture, timezone and matching ITDMS_API_URL. Never copy acceptance accounts, fixture databases or developer secrets into production.
- Choose one package root consistently (examples use D:/ITDMS in env files; service preview defaults C:/ITDMS). Update every absolute path before use. Restrict config to service-account read/admin write, app read/execute, data/logs appropriate write; protect backups independently. Do not grant broad Users write access.
- Loopback-only defaults require no inbound firewall opening. LAN use needs separately approved TLS, origin/cookie/proxy and firewall configuration. Do not expose PostgreSQL or API to the internet.
- Preview deploy/windows/nssm-services.example.ps1 with actual PackageRoot, NodeExe, NssmExe, PostgresService and WebPort. It PRINTS commands only, even with WhatIfOnly false. It now supplies protected --env-file paths, root node_modules Next entry, working directories, automatic start, dependencies, restart delay and log rotation. Client IT must approve the service wrapper/version, configure dedicated least-privilege identities and ACLs BEFORE starting. Default LocalSystem is not an accepted installation identity. No service credentials are embedded.
- PostgreSQL automatic service startup precedes API; API precedes Web. Dependency ordering is not readiness verification. Verify health and authenticated reads after startup, service restart, database reconnect and a separately authorized client-PC reboot. Record fixture business IDs and attachment hashes before/after, then remove only separately authorized UAT data.
- Use the existing weekly backup wrapper/task/runbook after the client confirms time/timezone, retention, off-machine encrypted destination and recovery owner. Pruning remains off. Check task result, persistent backup logs and failure visibility. Restore to a NEW isolated database/storage root and compare records, attachment hashes, login and exports. Historical restore evidence is not actual client-PC recovery acceptance.

### Current execution gates
PowerShell parses without syntax errors, but both preflight and service-preview execution are blocked by unsigned Internet-zone-marked scripts under RemoteSigned. IT must approve signing/trust handling; do not bypass policy or silently remove zone markers. Four Windows safety/manifest tests pass. The revised service recipe has syntax validation only, not execution/service/reboot proof. The package is PREPARED IN SOURCE, NOT ASSEMBLED OR INSTALLATION-VERIFIED.

Official Issuance/Return workbooks are already provisioned and verified locally; generic report layouts still need client approval where required. Older statements that quantity stock is unimplemented are superseded by the current delivery report's stock verification. Actual client-PC UAT remains mandatory.

## Local package completion — December 7

The current candidate is D:\ITDMS-Windows-Package-20261207, fresh API/web build mD5l-P49qnZCB3gBGBjqV;1374 manifest entries and official workbook hashes verified. Two isolated Node API/web/proxy startup/shutdown cycles passed; packaged SQL backup restored to a new test database and synthetic attachment bytes matched.5 Windows safety/exclusion tests passed. See CLIENT_DELIVERY_READINESS_2026-12-07.md for exact evidence and limitations.

RemoteSigned no longer blocks the three individually reviewed assembly/preflight/service-preview scripts after approved per-file Unblock-File with before/after matching SHA256; no policy setting changed. ZoneId3 came from downloaded source ZIP. On another machine, verify source/provenance/signatures/hash first, then use organizational signing or individually approved trust handling. Never unblock directories or use ExecutionPolicy Bypass. Other scripts are NOT implicitly trusted by this review.

Robocopy exclusions now use exact absolute repository paths, preventing both leaked acceptance artifacts and omitted storage/data source modules. Do not distribute the initial quarantined artifacts at D:\ITDMS-Package-Quarantine-20261207. Only the rebuilt candidate is the package. No production credentials or client database included; example values MUST be replaced privately before installation.

Service configuration is previewed, not registered. Require approved NSSM, real PostgreSQL automatic service name, dedicated accounts/ACLs, trusted scripts, valid absolute configuration paths, client-approved weekly backup schedule and restore location. Perform actual service restart, reconnect, offline/reboot and authenticated client-PC UAT before sign-off. Manual Node smoke is not proof of Windows automatic startup.

Uninstall/recovery is operator-controlled: verified fresh DB/storage backup first; stop/remove only approved ITDMS service/task identities; preserve data/config/backups and prior app release; never delete a shared PostgreSQL cluster/runtime or overwrite newer business writes. Production migration/deployment remains separately authorized.

## Backup scheduler hardening follow-up — December 7

Source run-scheduled-backup.ps1 now treats an explicit config as authoritative: inherited DATABASE_URL/backup settings cleared, missing database rejected, attachment/pruning/min-space flags parsed, env-enabled attachments require existing storage. Source register-weekly-backup.example.ps1 requires explicit approved -Day, -Time HH:mm and -ExpectedTimeZoneId before -Register; no implicit Sunday schedule, no timezone mutation.5 focused wrapper tests pass with synthetic fixtures; no scheduled task or real backup changed.

The already assembled package was deliberately NOT overwritten. Before client installation, use a separately reviewed updated package/manifest containing this follow-up commit; otherwise its older wrapper does not have these fixes. Existing files retain their own trust/signature requirements.

Automatic startup/service accounts/reboot still require client IT authorization and actual workstation testing. Backup artifacts are not encrypted by gzip/tar; approve encrypted off-machine storage/key custody, schedule/timezone/retention, alert operator and recovery objectives. Do not claim automatic external protection until configured and restore-tested. Monitor task result and fresh backup_complete logs; preserve failed sets/locks for diagnosis. No deletion or external upload authorized here.

## December 8, 2026 — isolated Windows client delivery completion

See [FINAL_DELIVERY_REPORT.md](./FINAL_DELIVERY_REPORT.md) and [INSTALL_CLIENT_WINDOWS.md](./INSTALL_CLIENT_WINDOWS.md) for the final standalone procedure and observed evidence. Fresh initialization, browser walkthrough, official exports, 35-table/attachment restore comparison, and three isolated virtual-account services passed. Service start/stop/restart, API child crash recovery and record/file persistence passed; temporary services were removed afterwards. No reboot, client-PC installation, production database change or hosted deployment was performed. Existing demo, packages, backups and legacy desktop shortcut remain preserved. Actual client UAT, PostgreSQL prerequisites, backup policy approval and baseline requirements PDF confidentiality review remain release gates. The dedicated release branch is release/windows-client-2026-12-07; the new private package records its exact final commit.
