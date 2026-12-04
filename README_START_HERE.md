# ITDMS — Start Here

**Delivery status: PARTIAL — NOT PRODUCTION READY.** All requested features are implemented and covered by
automated tests on the developer workstation. Three things were **not** done here and must be done on the client
PC before go-live: a real Windows installation, a backup + restore rehearsal, and client sign-off. See
`docs/handoff/KNOWN_LIMITATIONS.md`.

## Read in this order

| # | Document | What it answers |
|---|---|---|
| 1 | `docs/handoff/FINAL_VERIFICATION_REPORT.md` | What was tested, with exact results |
| 2 | `docs/handoff/RELEASE_NOTES.md` | What changed for users |
| 3 | `docs/handoff/KNOWN_LIMITATIONS.md` | What is not verified, and what to do about it |
| 4 | `docs/handoff/DEPLOYMENT_READINESS.md` | Installation / upgrade steps on the client PC |
| 5 | `docs/handoff/REQUIREMENTS_TRACEABILITY.md` | Each requirement → code → test |
| 6 | `docs/handoff/DECISION_REGISTER.md` | Rules chosen where the brief left a choice (please confirm) |
| 7 | `docs/handoff/DEFECT_LOG.md` | Defects found and fixed |
| 8 | `docs/handoff/TEST_MATRIX.md` | Every test suite and its result |
| 9 | `docs/handoff/UI_BUTTON_AUDIT.md` | Every changed button → API → permission → test |
| 10 | `docs/handoff/PHASE_LEDGER.md` | Phase-by-phase record |
| 11 | `docs/handoff/SECURITY_REPORT.md` | Security controls checked, open items |
| — | `CHECKSUMS.txt` (next to the ZIP) | SHA-256 of every delivered file |

Installation guides from earlier releases are still valid: `docs/deployment/WINDOWS_STANDALONE_INSTALLATION.md`,
`CLIENT_PC_INSTALLATION_CHECKLIST.md`, `WINDOWS_BACKUP_RESTORE_RUNBOOK.md`.

## What is not in this package

- No `.env` files, passwords, session secrets or tokens. Copy `apps/api/.env.example` and
  `apps/web/.env.example` and fill them in on the client PC.
- No database files, dumps or client records.
- The client's official XLSX templates (`Issuance.xlsx`, `Return.xlsx`) are not included (project policy:
  client files stay out of the source). Copy them into `storage/client-templates/` on the server, or point
  `ITDMS_ISSUANCE_TEMPLATE_PATH` / `ITDMS_RETURN_TEMPLATE_PATH` at them.
- No `node_modules` or build output. Run `npm ci`, then `scripts/windows/build-production.ps1`.
- The client PDFs (PO / LVO samples, background and database documents) are not included.

## Running the tests (developers only, disposable databases only)

Tests must run only against databases named `itdms_test*` or `itdms_e2e*` on a local, throw-away
PostgreSQL. Never point them at a live database.

```text
node scripts/dev/embedded-pg-test-cluster.mjs          # disposable cluster on 127.0.0.1:55440
npm run test --workspace=@itdms/api                     # API (Vitest) with DATABASE_URL → itdms_test
npm run test --workspace=@itdms/web                     # web unit tests
npx playwright test   (in apps/web, API on :3020 → itdms_e2e)   # full browser suite, one run
```
