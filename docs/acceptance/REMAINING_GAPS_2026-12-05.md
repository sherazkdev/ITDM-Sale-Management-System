# Remaining acceptance gaps - 2026-12-05

2026-12-06 latest: full35-table/10-attachment recovery now PASS; backup failure/retention5/5 PASS; additional financial read-only/search privacy/session browser2/2 PASS; original Excel source and API5 HTTP2/2 PASS after numbering fix. Those earlier gaps are closed only to these scopes. Public availability of baseline PDFs is now confirmed confidentiality FAIL. Outstanding: owner remediation, signed isolated Windows startup/stop/reboot and actual scheduled backup; service-account/other-user permissions; Excel desktop NOT RUN; missing clarification PDF/D-09/D-15; remaining exhaustive role/action/UI/report-value matrix. Single action plan: SECURITY_AND_WINDOWS_FINAL_GATES_2026-12-06.md.

## Latest delivery status (supersedes earlier inventories)

API4 malformed-upload fix and valid attachment roundtrips now PASS. Four document owner types, MIME/encoding/required-field rejection, direct restricted access, hashes/bytes/links/audits verified. Finance correction permission, posted immutability, retry idempotency, overpayment/no-extra-ledger, budget balance and browser reload PASS. EACH/FEET/KILOGRAM decimal roundtrip/overissue PASS. Earlier admin/contract/audit runtime blockers closed. Six new business scenarios PASS; no unresolved test failure in this targeted scope.

Still outstanding: full browser financial-correction variants, all role/action combinations and owner-level attachment access policy, exhaustive exports-to-DB comparison, Excel desktop/print, signed-script real offline install/service/reboot, scheduled backups, full attachment restore, missing clarification original/D-09/D-15, and Git confidentiality review of two baseline PDFs. No document archive endpoint exists in inspected routes; do not count invented deletion as a missing implementation. Windows safety source fixes/negative guards are not proof of actual installation. Consolidated details and manual actions: WINDOWS_DELIVERY_READINESS.md.

## Latest runtime closure

Operator switched API3 then frontend4; served web build ID matches and API readiness200. Blank-email browser flow, contract date/Save/DB/refresh/search and HTTP audit/session/duplicate behavior all PASS. Evidence build4-pending.log (3 PASS/1 search-selector FAIL including setup), build4-contract.log (2/2 PASS targeted rerun including setup). Those three runtime blockers are closed. Exact API artifact ID is not exposed; its new behavior is verified. Remaining client/deployment/exhaustive coverage gaps below are unchanged. No agent restart/push/merge/deploy.

## Current status supersedes the original prepared-only inventory

Environment recovered and verified.43 named gap scenarios executed across targeted runs:41 PASS,2 Build2 product FAIL (blank admin email and contract date loading). Both source-fixed, final runtime verification BLOCKED until operator switches API3/web4. Department CRUD, schedule lifecycle, software edit/invalid date, no-category asset/Return download, deterministic notifications, admin-with-email lifecycle, sensitive-module read/write denial, personal-field redaction and role/session revocation are now verified.10 Excel reports parse successfully. Five new user-service real-DB audit/rollback checks and two email unit checks pass. Do not continue to describe these as unexecuted.

Still NOT RUN comprehensively: financial correction/posted immutability browser combinations; every stock UOM/decimal edge; every attachment owner/download/archive and storage/audit reconciliation; role create/edit permission matrix; all employee/vendor invalid/duplicate variants; Excel export DB-value reconciliation and desktop pagination; every permission combination. Source-fixed HTTP admin audit requires API3. Contract edit and optional-email browser regression require final web4. Windows offline installation/scheduled jobs and attachment disaster recovery are mandatory outstanding gates. Existing client decisions D-09/D-15 and original clarification provenance remain BLOCKED.

Read FINAL_ACCEPTANCE_VERIFICATION.md and CRUD_FUNCTIONAL_TEST_MATRIX.md. Existing PASS applies only to documented scenarios, not all actions.

## New executable coverage prepared

`apps/web/e2e/acceptance-gaps.spec.ts`:22 anonymous read-denial cases; one restricted employee-reader case covers22 sensitive reads and17 write endpoints, plus allowed employee read and independent denied-create persistence check; one department browser scenario covers required validation, create/API201/Prisma persistence, duplicate rejection, edit, deactivate, refresh/search and row uniqueness. Total24 test cases. Synthetic user/role only; hard guard requires original verified cluster directory and existing itdms_e2e_utf8. No seed/reset/drop. Typecheck PASS; execution BLOCKED by unavailable/mismatched environment. No new test PASS claimed.

## Missing coverage inventory

For every module, remaining cross-cutting gaps include every relevant invalid/duplicate request, all individual read-vs-write permission combinations, revoked/expired sessions, database/audit side-effect assertions, and applicable search/refresh after mutation. Prepared read-only-role cases do not establish every role in the client matrix.

- Departments: new browser create/edit/deactivate scenario pending runtime; department read/manage separation and linked-record restrictions.
- Employees/vendors: complete duplicates/validation/permission combinations and independent DB/audit proof for each legacy UI action.
- Assets: serialized no-category browser creation/edit/validation; every UOM/decimal case for non-assets; financial redaction boundaries; movement concurrency/history and forbidden edits/deletion.
- PO/LVO/contracts: contract edit/archive restrictions and search/persistence; each type's invalid/duplicate/linked-document/export permission combinations; historical mapping remains unapproved.
- Invoices/payments/budgets: complete browser correction/edit/denial matrices, posted-record immutability and no-double-counting after each failure; financial corrections distinct from users.manage.
- Maintenance/schedules: schedule create/read/edit/disable, recurrence/notification assertions, validation and ownership/permissions.
- Software: edit/renewal, duplicate/invalid dates, related costs/links and denied actions.
- Documents: each supported owner type, download/archive authorization, invalid uploads and storage/DB/audit consistency; actual Return workbook browser download plus Excel desktop visual check.
- Notifications: deterministic generated fixture, read/mark-read persistence and isolation; conditional legacy scenario insufficient.
- Administration: browser user/role creation/edit/deactivation, grants/revocation, locked users, privilege escalation prevention, audit integrity and sensitive-field redaction.
- Reports/search: every Excel export with DB value comparison, scope/field permission inference, empty pagination and invalid bounds, browser permissions. Existing backspace regression already passed; not reopening it without evidence.

## Missing original clarification evidence

Original03_Client_Clarifications_Answered_2026-11-03.pdf remains absent from reference folder. README is secondary, not authoritative documentary verification. Exact original wording, exceptions, signatures/date/page provenance and visual comparison are BLOCKED for: initial full-access-user/role decisions; external SAP/manual approvals; multi-currency/payment-date FX; invoice-based budget commitment/utilization; official Excel forms/reports; Asset/Non-Asset/UOM; issuer/receiver/manual signatures; asset expiry/issuance references;60-day reminder lead; weekly backup location/external copying/overwrite policy; standalone offline Windows/network-later deployment. Latest explicit user requirements authorize the stated corrections but do not prove the missing PDF's text. No undocumented finance/contract/retention policy adopted. D-09 and D-15 remain unresolved; no new decision inferred from README or passing tests.
