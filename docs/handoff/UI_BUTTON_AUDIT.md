# ITDMS — UI Button & Action Audit (Phase 09)

**Method.** A static scan of all 49 `page.tsx` routes (`apps/web/src/app`) lists every `<Button>` and the
`PermissionKeys` each page checks. Each action is mapped to the API endpoint it calls and to the test that
exercises it. "Server-enforced" means the API rejects the call without the permission, whatever the UI shows.
Pages with no actions other than navigation are summarised at the end.

Legend — **E2E**: covered by the Playwright suite · **API**: covered by Vitest HTTP tests · **Static**: verified by
review only.

## Pages changed in this release

| Route | Action (button) | API | Gate (UI → server) | Coverage |
|---|---|---|---|---|
| `/assets/new` | Register asset (no Category field) | `POST /assets` | `assets.manage` → server-enforced; purchase cost shown only with `assets.financials.read` | E2E lifecycle (asserts Category absent), API acceptance |
| `/assets/new` | Save stock entry (non-asset, no Category) | `POST /non-asset-stock-items` | `assets.manage` | E2E wave3 (asserts Category absent), API acceptance |
| `/assets/[id]` | **Update status** (In stock ↔ Under maintenance) | `POST /assets/:id/status` | `assets.manage` → server-enforced | API acceptance + RBAC test |
| `/assets/[id]` | **Dispose off** (reason required) | `POST /assets/:id/status` `DISPOSED` | `assets.manage`; shown only for In stock / Under maintenance | API acceptance (422 without reason, terminal afterwards) |
| `/assets/[id]` | **Write-off** (reason required) | `POST /assets/:id/status` `WRITTEN_OFF` | same; Issued assets refused (409) | API acceptance |
| `/assets/[id]` | Status changes table | `GET /assets/:id/status-history` | `assets.read` | API acceptance |
| `/purchase-orders/new` | Add line / Remove line (live total + LVO/PO preview) | — (client side) | `purchaseOrders.manage` | web unit preview test |
| `/purchase-orders/new` | **Create purchase order** (header + lines atomically, manual FX block for non-USD) | `POST /purchase-orders` | `purchaseOrders.manage` → server-enforced | E2E lifecycle, API acceptance |
| `/purchase-orders` | Type column + **Order type filter** (LVO / PO / Needs review) | `GET /purchase-orders?orderType=` | `purchaseOrders.read` | API acceptance (`orderType=PO`) |
| `/purchase-orders/[id]` | **Record / Update FX rate** (rate + date + source) | `PATCH /purchase-orders/:id` | `purchaseOrders.manage`; non-USD only | API acceptance (422 without date/source, re-classified with) |
| `/purchase-orders/[id]` | Add line (now with unit of measure) | `POST /purchase-orders/:id/lines` | `purchaseOrders.manage` | E2E lifecycle |
| `/contracts/new`, `/contracts/[id]` | Currency field; Edit → currency | `POST/PATCH /contracts` | `contracts.manage` | API acceptance |
| `/contracts/[id]` | **Contract financials** card (value, posted, remaining, paid, outstanding, drafts) | `GET /contracts/:id/financial-summary` | shown only with `invoices.read`; server requires `contracts.read` + `invoices.read` | API acceptance + RBAC (IT Staff 403) |
| `/invoices/new` | **Contract (from PO)** read-only field | `GET /purchase-orders/:id` | `invoices.manage` | E2E lifecycle (invoice flow) |
| `/invoices/[id]` | Post → over-PO / over-contract **warnings** toast | `POST /invoices/:id/post` | `invoices.manage` | API acceptance (2 warnings returned and stored in the audit entry) |
| `/vendors/new`, `/vendors/[id]` | Supplier code field | `POST/PATCH /vendors` | `vendors.manage` | Static + typecheck |
| `/maintenance` | **Quarterly schedules** link | — | `maintenance.read` | E2E routes |
| `/maintenance/schedules` | New schedule; due-state and status filters | `GET /maintenance-schedules` | `maintenance.read` / `.manage` → server-enforced | E2E routes, API RBAC |
| `/maintenance/schedules/new` | **Create schedule** (calendar preview) | `POST /maintenance-schedules` | `maintenance.manage` | E2E routes (renders), API acceptance |
| `/maintenance/schedules/[id]` | **Complete current period** | `POST /maintenance-schedules/:id/complete` | `maintenance.manage`; idempotent | API acceptance (409 wrong period, replay = same record) |
| `/maintenance/schedules/[id]` | Pause / Resume / **End schedule** (confirm) | `PATCH /maintenance-schedules/:id` | `maintenance.manage`; ended cannot be reactivated (409) | API acceptance (pause blocks completion, end is final, 3 audit rows) |
| `/search` | Order type + USD equivalent; schedules table; corrected asset/maintenance/movement columns; budget columns (no double count) | `GET /search/purchase-orders/:po` | `search.read`; money only with `invoices.read`/`budgets.read` | E2E po-search-hub, API acceptance + RBAC |

## Unchanged pages — inventory

| Route | Buttons found | UI permission checks |
|---|---|---|
| `/admin` | Create user, Edit, Roles, Update roles, Save | none in page — menu link needs `users.manage`; API enforces `users.manage` |
| `/admin/audit` | Apply filter, Details | `audit.read` |
| `/asset-categories` | Add category, Edit, Create, Save, Cancel | `assets.manage` |
| `/asset-issuance` | Review issue, Return selected, Clear selection | `assets.issue`, `assets.return`, `reports.read` |
| `/budgets` | Add financial year, Add allocation, Append ledger entry, Review allocation correction, Load, Open PO/vendor | `budgets.manage`, `financial.corrections`, `reports.read` |
| `/documents` | Review upload, Load metadata, Download | `documents.manage`, `documents.read` |
| `/employees`, `/employees/new`, `/employees/[id]` | Add / Create / Save, Deactivate, Permanently remove | `employees.write`, `employees.delete`, `employees.personal.read` |
| `/invoices/[id]` | Review payment, Review correction, View audit log | `invoices.manage`, `financial.corrections` |
| `/maintenance/[id]`, `/maintenance/new` | Create request, Edit, Complete, Save | `maintenance.manage` |
| `/reports` | Preview JSON, Export | API enforces `reports.read` |
| `/settings/*` | Save / Update password / role editor (New, Edit, Delete) | `roles.manage`, `users.manage` where relevant |
| `/software-licenses*` | New, Edit, Renew, Save | `licenses.manage` |
| `/vendors*` | Add, Edit, Archive, Save | `vendors.manage` |
| `/dashboard`, `/help`, `/notifications`, `/asset-history`, `/departments`, `/login` | Refresh / Open / View / Retry | section-level checks on dashboard; others read-only |

## Findings

1. Every mutating button added in this release is hidden without its permission **and** rejected by the API
   without it (see `phase08-new-endpoints-rbac.test.ts`).
2. Destructive or irreversible actions (Dispose off, Write-off, End schedule) need a reason or a confirmation dialog.
3. No button calls an endpoint that does not exist (typecheck + production build + E2E route sweep).
4. `/admin` has no in-page "no access" message for users who type the URL without `users.manage` (data is still
   protected by the API). Recorded as a UX follow-up, not a security defect.
