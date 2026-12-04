# ITDMS — Known Limitations and Items Not Verified

Read this before installing on a client PC. Each item says **what is missing**, **why**, and **what to do**.

## Not executed in this delivery (environment limits)

| Code | Item | Why | What to do |
|---|---|---|---|
| WINDOWS_REAL_MACHINE_TEST_NOT_RUN | Installation on a real client PC / offline Windows server | Work ran on the developer workstation only. No client hardware was available. | Follow `docs/deployment/WINDOWS_STANDALONE_INSTALLATION.md` and `CLIENT_PC_INSTALLATION_CHECKLIST.md` on the target PC, then run `scripts/windows/production-smoke.ps1`. |
| BACKUP_RESTORE_NOT_EXECUTED | Running `backup-itdms.mjs` / `restore-rehearsal.mjs` | This PC has no `pg_dump` / `pg_restore` (embedded PostgreSQL ships only `postgres`, `initdb`, `pg_ctl`) and no Docker. The scripts were reviewed, not run. | On the client PC install the PostgreSQL 17 client tools, then run one backup and one restore rehearsal into a scratch database before go-live (`WINDOWS_BACKUP_RESTORE_RUNBOOK.md`). |
| PRE_MIGRATION_BACKUP_NOT_EXECUTED | New mandatory backup step in `build-production.ps1 -RunMigrations` | Same reason (no `pg_dump`). Script parses cleanly in PowerShell 5.1. | First upgrade on the client PC exercises it; if it fails, migrations are **not** applied. |
| ORIGINAL_REFERENCE_ONLY_NOT_SUPPLIED | Reconciliation of the 270-entry dirty worktree mentioned in the handoff | That folder was not in the supplied ZIP. | Supply it if those changes matter; they can then be compared against this release. |
| GITHUB_NOT_PUSHED | Git remote / push | No authorised remote or credentials were provided (by instruction). Work is in local commits only. | Owner pushes the delivered source to their own private repository. |

## Functional limitations (by design or awaiting client decision)

| Area | Limitation | Decision ref |
|---|---|---|
| Expiry reminders | A milestone day (60, 30, 15, 7, 5, 4, 3, 2, 1, 0) that passes while the PC is switched off is not back-filled. | D-15 |
| Scheduler | Runs inside the API process. If the API is stopped, no reminders are produced until it starts again (it scans 30 s after start-up). | D-14 |
| Over-invoicing | Posting above the PO total or contract value is a **warning**, not a block. | D-09 |
| Non-USD orders | Need a manually entered FX rate (with date and source) before they get an LVO/PO type; budget posting of non-USD invoices still needs the manual commitment rate as before. | D-03 |
| Legacy contracts | Contracts created before this release have no currency unless every linked PO shares one; their *Remaining* shows "—" until a currency is set on the contract. | D-08 |
| PO totals visibility | PO list/detail show totals to anyone with `purchaseOrders.read` (unchanged). Finance fields stay hidden in PO search, invoices and budgets. | DEFECT_LOG |
| Stored PO status | Still `APPROVED` internally for compatibility; the UI shows "Recorded (approved externally)". | D-05 |
| Next.js lint command | `next lint` is deprecated upstream (Next 16); it still works on 15.5. | — |

## Documents supplied but not used as data

The client PDFs (PO 3000005215, LVO 3000005590, Background & Objective, Database Structure) were used only as
**format and requirement references**. They are **not** included in the delivery ZIP. The PO and LVO samples
contain supplier bank details and personal contacts and were never added to the repository. The two requirement
PDFs that were already in the supplied source tree (`requirements/*.pdf`) stay in the local repository but are left
out of the ZIP. No signatures, logos or bank details were reproduced.
