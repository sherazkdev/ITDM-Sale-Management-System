# Operator-only acceptance switch

**Historical commands below are superseded.** Operator has now activated API5 and frontend4; official workbook HTTP checks2/2 PASS. No further acceptance service switch is requested. Use SECURITY_AND_WINDOWS_FINAL_GATES_2026-12-06.md for the single remaining manual action plan; do not downgrade to the earlier API3 command below.

The agent has not stopped or restarted services. Use the existing API and web PowerShell terminals so their verified acceptance-only environment remains available. PostgreSQL55448 stays running. Do not substitute the personal5433 database or initialize/reset anything.

After the final web4 build completes, manually stop only the API process in its own terminal with Ctrl+C, then:

```powershell
Set-Location 'D:\ITDM-Sale-Management-safe-integration'
$acceptanceUri = [Uri]$env:DATABASE_URL
if ($acceptanceUri.Host -ne '127.0.0.1' -or $acceptanceUri.Port -ne 55448 -or $acceptanceUri.AbsolutePath -ne '/itdms_e2e_utf8') { throw 'Acceptance database environment is missing or incorrect; do not start' }
$env:PORT = '3040'
node apps/api/dist-acceptance-3/index.js
```

In the existing web terminal, manually stop only its Next.js process with Ctrl+C, then:

```powershell
Set-Location 'D:\ITDM-Sale-Management-safe-integration'
if (-not (Test-Path -LiteralPath 'apps/web/.next-acceptance-4/BUILD_ID')) { throw 'Build4 is not ready' }
$env:ITDMS_ACCEPTANCE_BUILD = '4'
$env:ITDMS_API_URL = 'http://127.0.0.1:3040'
npm run start --workspace=@itdms/web -- --hostname 127.0.0.1 --port 3041
```

API3 contains the admin audit/session fixes. Web4 contains both optional-email and contract-date fixes; it supersedes the earlier web3 switch suggestion. Existing Build2/3 artifacts are retained. Do not use build/seed/migration/reset commands during this switch.

Required follow-up: verify served build ID and readiness, run `acceptance-gaps.spec.ts` filtered to `without optional email|contract browser`, and verify user create/update/role audit rows through the HTTP API. Keep HTTP audit acceptance BLOCKED until actually executed. No claim that source-service audit checks prove the running API has the fix.
