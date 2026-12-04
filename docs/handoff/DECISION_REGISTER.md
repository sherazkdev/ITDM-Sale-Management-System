# ITDMS — Decision Register (Phases 01–12, December 2026)

Decisions taken while implementing the master handoff. **Client-confirmed** means the rule came from the
handoff/client documents. **Implementation default** means the handoff left it open; the default chosen is
the safest reversible one and is listed here so the client can confirm or change it.

| # | Area | Decision | Source | Reversible? |
|---|---|---|---|---|
| D-01 | PO / LVO type | Order total **below USD 2,000.00 = LVO**; **USD 2,000.00 and above = standard PO**. Classified from the **saved line totals**, never from a header field. | Client-confirmed | — |
| D-02 | PO / LVO rounding | USD equivalent is rounded **half-up to cents** before comparing (USD 1,999.995 → 2,000.00 → PO). The web preview uses exact decimal maths so it matches the server. | Implementation default | Yes (one constant) |
| D-03 | Non-USD orders | A PKR/EUR/… order is classified **only** with a manually recorded rate **plus rate date and rate source**. No live FX, no assumed rate. Without a rate the order is saved as *needs FX rate* (type = null). | Client-confirmed (no implicit FX) | — |
| D-04 | Empty orders | An order with no lines (total 0) is **not classified** (no "$0 LVO"). | Implementation default | Yes |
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
| D-17 | Category | Removed from the Add Stock UX only. Category tables, columns and the category admin page are **kept**; `category_id` is now nullable. | Client-confirmed (do not drop) | — |
| D-18 | API rate limiting | Buckets per session (hashed cookie) with a per-address ceiling (10× session limit), production 600 / 6,000 per 15 min. Raising limits above the development default is accepted **only** for loopback + `itdms_test*`/`itdms_e2e*` databases (fail-closed). | Implementation (DEF-007 fix) | — |
| D-19 | Pre-migration backup | `build-production.ps1 -RunMigrations` now takes a backup first and aborts if the backup fails, unless the operator passes `-SkipPreMigrationBackup`. | Implementation default | — |
| D-20 | Automatic hosted deploys | Netlify builds are skipped unless the site sets `ITDMS_ALLOW_NETLIFY_DEPLOY=1`; Render `autoDeploy: false` kept. | Client instruction (prevent automatic deploys) | — |
