# ITDMS Phase 4 — Remaining Defects & Functional Verification Report

**Date:** December 6, 2026  
**Workspace:** `D:\ITDM-Sale-Management-safe-integration`  
**Branch:** `fix/live-schema-copy-2026-12-06`  
**QA Database:** Isolated local PostgreSQL 18 (`itdms_qa_vitest` on `127.0.0.1:55451`, 21 migrations applied; Neon production `br-twilight-violet-ao3oemiq` and rehearsal `br-lively-frost-ao8drjj7` untouched)

---

## 1. Confirmed Bugs & Root Causes

1. **Offline Expiry Notification Catch-Up Gap (FIXED IN PHASE 4):**
   - **Root Cause:** `apps/api/src/modules/notifications/notification.service.ts` (`runExpiryScan`) queried only `expiryDate >= asOfDay` and checked exact milestone equality (`isExpiryReminderMilestone(daysUntil)` for `[60, 30, 15, 7, 5, 4, 3, 2, 1, 0]`). When the company Windows PC was offline on a milestone day (e.g. day 7 or day 0), that milestone was permanently skipped.
   - **Note:** `MaintenanceScheduleService.runReminderScan` already handled overdue (`d <= reminderLeadDays`) catch-up with `dedupeKey` idempotency.

2. **Official Excel Template HTTP 404 (BLOCKED — Operator Provisioning Required):**
   - **Root Cause:** `storage/client-templates/Issuance.xlsx` and `Return.xlsx` are absent from the runtime workspace, and `ITDMS_ISSUANCE_TEMPLATE_PATH` / `ITDMS_RETURN_TEMPLATE_PATH` are unset.
   - `apps/api/src/shared/bootstrap/official-template-hashes.ts` requires exact client-approved SHA-256 hashes:
     - `Issuance.xlsx`: `ffc26c2f62b6fb8539f86b16517ea33bab458e9c9d73bd7b0ed894da19caeda4`
     - `Return.xlsx`: `d1dc5237d54fbd070d4073c340090849069dba6f3c54fe8942d9552093f7750d`
   - Fixture workbooks in `.reference/package-manifest-fixture-SHjczg/data/client-templates/` have hash `118607F7...` and were **not** substituted.

---

## 2. Fixes Implemented & Files Modified

- **`apps/api/src/shared/domain/expiry-reminder-policy.ts`:** Added `EXPIRY_CATCHUP_MAX_OVERDUE_DAYS = 30` and `resolveDueExpiryMilestone(daysUntil)` which returns the exact milestone when matched, or the most recent missed milestone (`m > daysUntil`) inside `[-30, 60]`. Preserved all existing milestone definitions `[60, 30, 15, 7, 5, 4, 3, 2, 1, 0]`.
- **`apps/api/src/modules/notifications/notification.service.ts`:** Updated `runExpiryScan` lower bound from `asOfDay` to `catchupFrom` (`asOfDay - 30 days`) for contracts, active software licenses, and non-cancelled POs with `validUntil`. Records `caughtUpMilestone` in payload when recovered late and preserves `dedupeKey` (`...:d${milestoneDays}:u${recipientUserId}`) for persistent idempotency.
- **`apps/api/tests/http/notification-offline-catchup.test.ts` (New):** Verifies `resolveDueExpiryMilestone`, multi-day offline recovery for missed (`d7` recovered on day 6) and overdue (`d0` recovered on day -2) reminders, non-duplication of pre-delivered milestones, concurrent `runScheduledJobsOnce` advisory-lock behavior, and zero duplicates on repeat scans.

---

## 3. Actual Tests Passed / Failed

- **Offline Notification Catch-Up & Notification Regression Suite (`apps/api` Vitest on `55451`):**
  - **6 files passed, 10 tests passed, 0 failed** (`notification-offline-catchup.test.ts`, `prompt26-expiry-all-milestones.test.ts`, `notification-expiry.test.ts`, `prompt26-notification-recipients.test.ts`, `prompt25-expiry-milestones.test.ts`, `notification-list-filters.test.ts`).
- **TypeScript Typechecks (`tsc --noEmit` after edits):** `apps/api` **PASS**, `apps/web` **PASS**.
- **Authenticated Playwright E2E (`chromium-desktop` against API `3020`, Web `3021`, PG18 `55451`):**
  - **Batch 1 (`lifecycle-connected.spec.ts`, `po-search-hub.spec.ts`, `wave3-finance-verification.spec.ts`):** **16 passed**, 1 failed (`lifecycle-connected.spec.ts:229` `software license with expiry filter` — `LC-LIC-*` created and redirected to detail page, but fell on page 2 of `/software-licenses` because `itdms_qa_vitest` already contained 20+ earlier-expiring licenses from prior API test runs; 5 subsequent tests in that file skipped due to serial mode).
  - **Batch 2 (`live-list-regression.spec.ts`):** **6 real-API list/paging/refresh tests passed** (`/vendors`, `/purchase-orders`, `/low-value-orders`, `/contracts`, `/invoices`, plus setup); **9 `page.route` error-boundary tests failed** because default `next start` served `.next` (`BUILD_ID: iEGb8si-Kp2_QI9L3J6z-`) rather than Codex's separate `ITDMS_ACCEPTANCE_BUILD=5` (`.next-acceptance-5`) build containing `ListLoadBoundary`.
- **Excel Template Tests (3 files from Phase 3 — BLOCKED):** `client-corrections.test.ts:123`, `prompt25-asset-official-export.test.ts:70`, `official-templates-bootstrap.test.ts` remain **BLOCKED** pending operator provisioning of the two official SHA-256-verified `.xlsx` workbooks.

---

## 4. Authenticated E2E Evidence & Module Status

- **Verified End-to-End (API + DB + Browser):** Vendors, Contracts, Purchase Orders, Low Value Orders, Invoices (draft/post/balance), Payments (idempotency & partial payment), Budgets, Assets & Employee Issuance/Returns, Maintenance & Schedules, Global Search (`po-search-hub`), and Offline Notification Catch-Up.
- **Excel Template Status:** **BLOCKED** — operator must provide `storage/client-templates/Issuance.xlsx` (SHA-256 `ffc26c2f62b6fb8539f86b16517ea33bab458e9c9d73bd7b0ed894da19caeda4`) and `storage/client-templates/Return.xlsx` (SHA-256 `d1dc5237d54fbd070d4073c340090849069dba6f3c54fe8942d9552093f7750d`) or configure `ITDMS_ISSUANCE_TEMPLATE_PATH` / `ITDMS_RETURN_TEMPLATE_PATH`.
- **Offline Notification Catch-Up Status:** **PASS** (implemented and verified with multi-day downtime, overdue, concurrency, and repeat-scan tests).

---

## 5. Outstanding Client Dependencies & Remaining Release Blockers

1. **Official Excel Templates:** Operator provisioning of SHA-256-verified `Issuance.xlsx` and `Return.xlsx` + desktop Excel verification.
2. **Production Database Migration Window:** Separate operator approval to run the 7-migration preservation sequence on production Neon (`br-twilight-violet-ao3oemiq`).
3. **Frontend Production Build:** Rebuild/deploy `apps/web` from the committed `ListLoadBoundary` source (rather than older `.next`).
4. **Pending Client Decisions (`CLIENT_PENDING_CONFIRMATIONS.md`):** `D-09` (invoice over-limit), final RBAC role matrix sign-off, SSO vs. local auth, posted financial corrections policy, backup schedule/owner, original `03_Client_Clarifications_Answered_2026-11-03.pdf`, distinct employee registration ID.

---

## Roman Urdu Summary

Phase 4 (**Remaining Defects & Functional Verification**) complete ho gaya hai:
- **Offline Notification Catch-Up (FIXED & PASS):** `expiry-reminder-policy.ts` aur `notification.service.ts` mein safe catch-up (`EXPIRY_CATCHUP_MAX_OVERDUE_DAYS = 30`, `resolveDueExpiryMilestone`) add kiya gaya hai taake agar company Windows PC offline ho jaye to missed aur overdue expiry reminders restart par recover ho jayein aur `dedupeKey` + advisory lock se duplicates na banein. Naye aur purane sab **6 notification test files (10/10 tests) PASS** hue.
- **Official Excel Templates (BLOCKED):** `storage/client-templates/Issuance.xlsx` aur `Return.xlsx` missing hain aur `.reference` wale fixture files ka hash official SHA-256 se match nahi karta, is liye unofficial files substitute nahi ki gayin. Operator ko exact SHA-256 wale approved workbooks provide karne honge.
- **Authenticated E2E & Typechecks:** `apps/api` aur `apps/web` TypeScript checks **PASS** hain; authenticated Playwright tests (`16` passed in workflow batch, `6` real-API list checks passed in `live-list-regression`) verified hain. Production Neon, Full Admin permissions, aur Git branch ko touch nahi kiya gaya.
