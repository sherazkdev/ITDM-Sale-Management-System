# ITDMS — Decision Register (Phases 01–12, December 2026)

Decisions taken while implementing the master handoff. **Client-confirmed** means the rule came from the
handoff/client documents. **Implementation default** means the handoff left it open; the default chosen is
the safest reversible one and is listed here so the client can confirm or change it.

| # | Area | Decision | Source | Reversible? |
|---|---|---|---|---|
| D-01 | PO / LVO type | **Explicitly chosen PO or LVO workflows; amount does not assign type.** This supersedes the preliminary USD 2,000 rule. Existing historical types are preserved. | Latest explicit client instruction, December 2026 | Historical remapping requires verified approval |
| D-02 | Amount rounding | Currency amounts retain existing decimal rounding; rounding never changes PO/LVO type. | Latest explicit client instruction supersedes classification comparison | Yes |
| D-03 | Non-USD orders | Explicit PO/LVO type is independent of currency. USD reporting uses a manually recorded rate/date/source where needed; no live or assumed FX. | Latest explicit client instruction | No implicit FX |
| D-04 | Empty / historical orders | New orders retain their explicit type even before lines are added. Historical null types stay unconfirmed pending verified mapping. | Current implementation and latest client instruction | No automatic historical classification |
| D-05 | PO approval | ITDMS has **no internal approval step**. Orders are approved outside ITDMS (SAP / manual). The stored status value stays `APPROVED` for database/API compatibility (`prompt25-po-auto-approve` test) and is shown as **"Recorded (approved externally)"**. | Client-confirmed (no internal approval) | — |
| D-06 | Charges / discounts | Freight, installation, discounts are entered as **PO lines** (line type *Charge*); no separate header charge fields. | Implementation default | Yes |
| D-07 | Contract consumption | **Posted** invoices consume the contract; drafts never do. Payments change *Paid / Outstanding* only and never reduce *Remaining* a second time. | Client-confirmed | — |
| D-08 | Contract currency | Only invoices in the contract currency reduce *Remaining*; other currencies are listed separately, never summed. Legacy contracts get a currency only when all linked POs share one currency; otherwise it stays empty and the UI says so. | Client-confirmed (no implicit FX) + migration default | Yes |
| D-09 | Over-PO / over-contract invoices | Posting an invoice that takes posted totals above the PO total or the contract value is **allowed with a warning** (shown in the UI and written to the audit log), not blocked — override policy was not specified. | Implementation default | Yes (switch warning → 422) |
| D-10 | Invoice ↔ contract | The invoice contract is **derived from the PO** and read-only. A request naming a different contract is rejected (422). | Client-confirmed | — |
| D-11 | Quarterly maintenance | Due date *n* = first due date + *n* × interval **calendar months**, always computed from the original first date and clamped to month end (31 Jan → 30 Apr → 31 Jul → 31 Oct). Never "+90 days". Default interval 3 months. | Client-confirmed (every 3 calendar months) | — |
| D-12 | Completing a period | Only the **current** period can be completed; replaying the same completion is idempotent (returns the original record). | Implementation default | — |
| D-13 | "Today" for date rules | Organisation calendar **Asia/Karachi** (override `ITDMS_ORG_TIMEZONE`), so items do not flip to overdue at 05:00 local time. | Implementation default | Yes (env) |
| D-14 | Reminder scheduler | In-process scheduler runs expiry + maintenance scans at start-up (+30 s) and every 6 h (`ITDMS_SCHEDULED_JOBS_INTERVAL_MINUTES`). **On by default only in production**, never under tests. A PostgreSQL advisory lock keeps a scan single-instance. | Implementation default | Yes (env) |
| D-15 | Missed expiry milestones | Existing exact-milestone semantics (60, 30, 15, 7, 5, 4, 3, 2, 1, 0 days) kept; a milestone missed while the PC was off is **not** back-filled. Maintenance reminders do not have this gap: they fire for any day inside the lead window. | Client-approved milestones; catch-up unconfirmed | Yes |
| D-16 | Asset disposition | Manual transitions: In stock ↔ Under maintenance, and either → **Disposed off** / **Written off** (terminal, reason required). An **Issued** asset must be returned first. Every change is stored in `asset_status_changes` and audited. | Client-confirmed (Update Status / Dispose / Write-Off) | — |
| D-17 | Category | Asset Categories navigation and unnecessary category controls removed. Existing tables/FKs/records and legacy admin route retained; category selection is optional. | Latest explicit client instruction | No destructive deletion |
| D-18 | API rate limiting | Buckets per session (hashed cookie) with a per-address ceiling (10× session limit), production 600 / 6,000 per 15 min. Raising limits above the development default is accepted **only** for loopback + `itdms_test*`/`itdms_e2e*` databases (fail-closed). | Implementation (DEF-007 fix) | — |
| D-19 | Pre-migration backup | `build-production.ps1 -RunMigrations` now takes a backup first and aborts if the backup fails, unless the operator passes `-SkipPreMigrationBackup`. | Implementation default | — |
| D-20 | Automatic hosted deploys | Netlify builds are skipped unless the site sets `ITDMS_ALLOW_NETLIFY_DEPLOY=1`; Render `autoDeploy: false` kept. | Client instruction (prevent automatic deploys) | — |

December 6 migration warning: the historical phase03 SQL still contains the superseded amount-based USD backfill. Its applied checksum is preserved. Do not deploy it to an older production database without the approved preservation procedure in `docs/acceptance/LIVE_RETEST_AND_RELEASE_CHECKLIST.md`. D-09 and D-15 remain unresolved.
