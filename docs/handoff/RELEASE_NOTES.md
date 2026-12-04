# ITDMS — Release Notes (December 2026, Phases 00–12)

Status: **PARTIAL — NOT PRODUCTION READY** until the on-site checks in `DEPLOYMENT_READINESS.md` pass.

## What users will see

### Assets and stock
- **Add Stock** no longer asks for a Category, for either assets or non-asset stock. Existing categories are kept
  and still visible on the category admin page.
- The asset code is entered by hand and must be unique.
- New actions on an asset: **Update status** (In stock ↔ Under maintenance), **Dispose off** and **Write-off**.
  Dispose and write-off need a reason and are final. An issued asset must be returned first. Every change is
  listed under **Status changes** on the asset page.
- Non-asset quantities accept decimals (for example 2.5 metres).

### Purchase orders
- A new order is created **with its lines in one step**. The form shows the running total and whether it will be
  an **LVO** (below USD 2,000) or a **PO** (USD 2,000 and above).
- The type is always worked out from the saved line totals. Orders in PKR or another currency need a
  **manually entered FX rate, its date and its source**; until then they show "Needs FX rate".
- The list has a **Type** column and an order-type filter.
- There is no approval step in ITDMS. Orders show **"Recorded (approved externally)"**, because approval
  happens outside ITDMS.
- New order fields: subject, quotation reference, delivery details, terms, unit of measure per line, and the
  vendor's supplier code.

### Contracts, invoices and budgets
- Contracts have a **currency** and a **Contract financials** card: value, posted invoices, remaining,
  paid and outstanding.
- Only **posted** invoices use up a contract or budget. Payments change *Paid / Outstanding* only; they are never
  subtracted a second time.
- An invoice takes its contract from its PO automatically.
- Posting an invoice that goes above the PO total or the contract value shows a **warning**. The warning is
  also saved in the audit log.

### Quarterly maintenance
- New **Maintenance → Quarterly schedules**. A schedule is linked to a PO and/or a contract and falls due every
  3 calendar months (for example 31 Jan → 30 Apr → 31 Jul).
- **Complete current period** records the visit and moves the schedule to its next due date. Schedules can be
  paused, resumed or ended; an ended schedule cannot be restarted.
- Reminders for due and overdue maintenance, and for expiring contracts and licences, are now produced
  automatically by the server. Nobody has to press a button.

### Global PO search
- Fixed blank Status, Price and Date columns, and broken maintenance links.
- Fixed a budget figure that counted a paid invoice twice.
- Search now shows the order type, quarterly schedules and maintenance records.
- Money columns appear only for users allowed to see finance data.

## Fixes behind the scenes
- **Rate limiting** now works per signed-in session instead of one shared limit for the whole office. This was
  the cause of the "too many requests" failures (DEF-007).
- Session cookies are no longer written to the server log (DEF-013).
- Upgrades with `-RunMigrations` take a database backup first and stop if the backup fails.
- Hosted (Netlify) builds no longer deploy automatically.

Full details: `DEFECT_LOG.md`, `DECISION_REGISTER.md`, `KNOWN_LIMITATIONS.md`.

## Database changes
Five additive migrations (`20261203100000` … `20261203130000`): nullable category, asset status history,
PO classification and header fields, contract currency, maintenance schedules. Nothing is dropped. No cascade
deletes were added.
