# PO / LVO separation report

## Implementation

- Procurement navigation: Vendors → Purchase orders → Low Value Orders → Contracts.
- Dedicated `/purchase-orders` and `/low-value-orders` list/new/detail/edit routes reuse internal OrderList/OrderCreate/OrderDetail/OrderEdit components. Each create route has an immutable type; LVO defaults to PKR but permits other currencies.
- POST `/purchase-orders` requires `orderType=PO`; POST `/low-value-orders` requires `orderType=LVO`. Missing, invalid and cross-route types are rejected. Header PATCH rejects attempts to change type. The legacy shared purchase-order read API remains available to existing linked-record selectors.
- LVO detail API checks stored type. Both types share the existing primary key, vendor/contract/invoice/budget/stock/document relationships and existing procurement permissions.
- Existing `order_type` values are never rewritten by an amount/FX edit. Historical null types remain null and have a separate historical-review filter in the PO register. No historical mapping is invented.
- Nullable delivery/completion period and Incoterms columns are additive. Supplier code, quotation/date, subject, delivery contact/location, currency, units and charge lines remain supported. No financial policy or approval stage was added.
- Register Excel export filters by PO/LVO/historical-review type and includes the stored type. It remains a register export, not a pixel-identical reproduction of either original PDF.

## Verified evidence

`apps/api/tests/http/client-corrections.test.ts` creates two-line PKR PO and LVO fixtures totaling 200,000, verifies database lines/vendor/contract references, distinct listings, reload through API, edited header persistence, documented manual FX without changing type, linked invoice/budget, duplicate rejection, type mismatch rejection and filtered export rows. Existing finance tests verify partial payments and no double commitment/utilization. Historical-null fixture remains null after adding a line.

## Migration and rollback safety

`20261204090000_search_indexes` adds pg_trgm search indexes. `20261204091000_order_delivery_fields` adds two nullable columns. These were applied only to the independently verified disposable PostgreSQL cluster under `.reference/acceptance-20261204-pg` on port 55448. No production migration was run. A code rollback can leave additive columns/indexes intact; do not delete/reclassify business rows. Environments need permission to install pg_trgm before applying the index migration.

## Remaining acceptance gates

Browser workflows have not passed: the running API serves older code (new endpoints return 404), and the running web process refers to stale static chunks. Full branded PDF print fidelity, structured discount/tax interpretation and any unresolved finance policies are not claimed. The samples contain inconsistent tax wording; they are not sufficient authority for a new tax rule.

## Resumed browser verification (2026-12-04)

This update supersedes earlier statements that login is blocked. Both services return HTTP 200 and real Chromium login PASSED. USB/backspace, repeated edits, navigation/refresh across search/assets/employees PASSED with no uncaught page errors. Delayed search scope/clear PASSED. Six injected-error scenarios initially failed because a locator matched both the application's error and Next.js route announcer; selector corrected, rerun pending. PO/LVO persistence scenarios are running; no CRUD PASS claimed yet. Evidence: `.reference/browser-corrections-current.log`.

Fresh UTF8 full API suite: **176/176, 52 files PASS**, `.reference/api-tests-utf8-full.log`. Targeted strengthened Unicode/workbook tests: **8/8 PASS**, `.reference/utf8-final.log`. Latest frontend suite: **83/83, 20 files PASS**, `.reference/web-tests-final.log`. API/Web typecheck and lint PASS, latest separate API/Web production builds PASS. The six originals were inspected; missing original clarification PDF remains BLOCKED.

## Completed browser checkpoint

`.reference/browser-resumed.log`: 31 scenarios, 28 PASS / 3 FAIL. Six recoverable HTTP errors (400/401/403/404/429/500), delayed scope/clear and mobile search PASS. Connected vendor create/edit/archive, vendor-contract-PO, invoice posting/payment/balance, budget allocation, employee create/edit/deactivate, serialized asset issue/return, maintenance completion, software, document upload, PO hub and audit scenarios PASS. These are the named scenarios, not proof of every action/permission in each module.

PO/LVO failures were ambiguous heading locators after successful database persistence; corrected to heading level 1. `.reference/order-browser.log`: 3/3 PASS (login plus PO and LVO). Both verify multiple lines, PKR200000, independent PostgreSQL persistence, reload, subject edit persistence, separated listings and mismatched route rejection.

USB backspace initially passed but failed on repetition: Assets search expected US and reverted to USB. Shared use-list-url-state navigated via router.replace on every keystroke. Changed to native history replacement, which installed Next.js app-router explicitly synchronizes with useSearchParams; reads current location to preserve successive patches. This is a reproduced input-state regression, not an observed Application error exception. New separate `.next-acceptance-next` artifact requires operator switch and browser rerun. Running services were not stopped. Complete acceptance remains OPEN.

Build2 completed checkpoint: backspace regression five repeats plus login6/6 PASS. Broader run262 PASS /1 FAIL /1 SKIPPED of264; old search-hub setup lacked explicit PO type and received422. Fixture corrected; search-hub setup and UI linked-record checks plus expanded PO/LVO mobile screens rerun4/4 PASS. No service restarted. Evidence: `.reference/build2-remaining.log`, `.reference/build2-final.log`, `.reference/build2-backspace.log`. No previously failed case in this turn remains failing; exhaustive client acceptance remains open.
