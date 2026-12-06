# Global and employee search acceptance

## Behavior

Employee directory: All (default), Employee Name, Employee Number, Phone / Contact Number, Email, and permission-restricted CNIC. No distinct registration-number field exists in the schema or original database proposal; it was not invented. Personal fields are redacted for callers without personal-data permission.

Global search: All, Employee, Vendor, Purchase Order, Low Value Order, Contract, Invoice, Asset / Inventory. Module permissions determine which SQL branches run. Responses contain only result kind, ID, label, reference and authorized destination. CNIC is excluded from matching for unauthorized callers, including All. Exact label/reference matches rank first, followed by deterministic grouping/name/ID ordering. Pagination caps at 50 results per global request; employee requests cap at 100. Global text is limited to 100 characters.

Queries use bound `Prisma.sql` values and escaped LIKE wildcards, never interpolated SQL from user input. Trigram indexes cover searched text fields and normalized contact expressions. Phone matching applies only to phone-shaped queries; identifiers with digits do not silently become phone searches.

The full PO relationship hub is preserved at `/search/order?po=...`. Search result links provide both record detail and linked-record retrieval for orders.

## Regression evidence

- Integrated API tests: partial/case-insensitive employee names, employee identifiers, normalized phone, email, CNIC permission exclusion, restricted module visibility, vendor phone, empty/whitespace, SQL-like punctuation, Unicode, safe limits and USB→US→U→empty requests.
- First full suite found `PREV-1` incorrectly matching phone digit 1. Root cause: normalization was applied to non-phone terms. Fixed with a phone-shape predicate, preserving the original import-preview no-persistence assertion.
- UI uses separate scoped query keys and cancellation signals; it clears results when raw input changes and provides retry for API errors.
- `e2e/client-corrections.spec.ts` includes exact backspaces, rapid edits, paste/clear, scopes during delayed requests, navigation/reload, responsive smoke and HTTP 400/401/403/404/429/500 responses. Error-injection cases are distinct from real API persistence flows.

## Actual browser outcome

Both service health/login HTTP requests returned 200. Playwright login setup timed out waiting for `#username`; the rendered body was blank. Browser network evidence: old CSS/chunk references returned HTML or HTTP 400. Served build ID `VDQTYRuC1KrqPT9jX4z4F` differed from on-disk `.next/BUILD_ID` `iEGb8si-Kp2_QI9L3J6z-`; referenced chunk `5015-aa96dde5e3474ff7.js` was absent on disk. Authenticated calls to the running API's new search/LVO endpoints returned 404.

This does NOT reproduce the user's USB application exception. Its original stack trace, failing request and root cause remain BLOCKED until a coherent revised browser stack is running. No claim that the original USB crash is fixed is made. See `.reference/browser-corrections.log` and ignored Playwright error context/screenshot.

## Resumed browser verification (2026-12-04)

This update supersedes earlier statements that login is blocked. Both services return HTTP 200 and real Chromium login PASSED. USB/backspace, repeated edits, navigation/refresh across search/assets/employees PASSED with no uncaught page errors. Delayed search scope/clear PASSED. Six injected-error scenarios initially failed because a locator matched both the application's error and Next.js route announcer; selector corrected, rerun pending. PO/LVO persistence scenarios are running; no CRUD PASS claimed yet. Evidence: `.reference/browser-corrections-current.log`.

Fresh UTF8 full API suite: **176/176, 52 files PASS**, `.reference/api-tests-utf8-full.log`. Targeted strengthened Unicode/workbook tests: **8/8 PASS**, `.reference/utf8-final.log`. Latest frontend suite: **83/83, 20 files PASS**, `.reference/web-tests-final.log`. API/Web typecheck and lint PASS, latest separate API/Web production builds PASS. The six originals were inspected; missing original clarification PDF remains BLOCKED.

## Completed browser checkpoint

`.reference/browser-resumed.log`: 31 scenarios, 28 PASS / 3 FAIL. Six recoverable HTTP errors (400/401/403/404/429/500), delayed scope/clear and mobile search PASS. Connected vendor create/edit/archive, vendor-contract-PO, invoice posting/payment/balance, budget allocation, employee create/edit/deactivate, serialized asset issue/return, maintenance completion, software, document upload, PO hub and audit scenarios PASS. These are the named scenarios, not proof of every action/permission in each module.

PO/LVO failures were ambiguous heading locators after successful database persistence; corrected to heading level 1. `.reference/order-browser.log`: 3/3 PASS (login plus PO and LVO). Both verify multiple lines, PKR200000, independent PostgreSQL persistence, reload, subject edit persistence, separated listings and mismatched route rejection.

USB backspace initially passed but failed on repetition: Assets search expected US and reverted to USB. Shared use-list-url-state navigated via router.replace on every keystroke. Changed to native history replacement, which installed Next.js app-router explicitly synchronizes with useSearchParams; reads current location to preserve successive patches. This is a reproduced input-state regression, not an observed Application error exception. New separate `.next-acceptance-next` artifact requires operator switch and browser rerun. Running services were not stopped. Complete acceptance remains OPEN.

## Build 2 verified and backspace regression passed

Served login HTML contains Build2 ID `8ettXCmwRlqJyiPq6TWoT`, identical to `.next-acceptance-next/BUILD_ID`; API readiness and login HTTP200. Neither service restarted by agent. Reproduced USB-to-US-to-U-to-empty regression repeated five times across Global Search, Assets and Employees, including rapid editing, clear, punctuation/Unicode, reload/navigation and uncaught-page-error checks: **6/6 PASS including login** (`.reference/build2-backspace.log`). This verifies the input-reversion fix; the originally reported Application error exception was not independently reproduced. Remaining browser scenarios running separately. Existing disposable fixtures retained; this is targeted regression verification, not a claim of a fresh empty full-suite run.

Build2 completed checkpoint: backspace regression five repeats plus login6/6 PASS. Broader run262 PASS /1 FAIL /1 SKIPPED of264; old search-hub setup lacked explicit PO type and received422. Fixture corrected; search-hub setup and UI linked-record checks plus expanded PO/LVO mobile screens rerun4/4 PASS. No service restarted. Evidence: `.reference/build2-remaining.log`, `.reference/build2-final.log`, `.reference/build2-backspace.log`. No previously failed case in this turn remains failing; exhaustive client acceptance remains open.
