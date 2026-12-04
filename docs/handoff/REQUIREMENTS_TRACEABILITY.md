# ITDMS — Requirements Traceability (master handoff → code → tests)

Status: **DONE** = implemented and covered by an automated test · **DONE (static)** = implemented, verified by
review/typecheck/build only · **PARTIAL** = some of it done · **BLOCKED** = cannot be done in this environment.

| # | Requirement (handoff) | Status | Implementation | Tests / evidence |
|---|---|---|---|---|
| R01 | Full Playwright suite: 0 failed, 0 unexpected not-run, no skipped/weakened tests, no 429 cascade | DONE | DEF-007 per-session rate limiting (`api-rate-limit.ts`), fail-closed overrides; production limits unchanged | one full run: 325 passed / 0 failed / 0 not run; 0 × HTTP 429 in the API log; `api-rate-limit.test.ts` (12) |
| R02 | Employee module audit | DONE (regression) | No functional change required; employee tests re-run | API `employee-management` (4), E2E `employee-management.spec.ts`, lifecycle employee tests |
| R03 | Add Stock without Category (asset + non-asset), category tables kept | DONE | migration `20261203100000…`; `assets/new/page.tsx` | API acceptance; E2E lifecycle + wave3 assert field absent |
| R04 | Manual unique asset code | DONE (existing, re-verified) | `normalizeAssetCode` + unique index | API acceptance (409 on duplicate) |
| R05 | Update Status / Dispose Off / Write-Off with history and audit | DONE | `asset-status.ts`, `AssetService.changeStatus`, `asset_status_changes` | API acceptance, unit transitions, RBAC |
| R06 | Non-asset decimal ledger | DONE (existing, re-verified) | D09 movement ledger | API `non-asset-stock-movements` (100 → 80 → 85 → 75 with decimals), concurrency tests |
| R07 | LVO < USD 2,000 / PO ≥ USD 2,000 from line totals | DONE | `po-classification.ts`, `recomputeHeaderTotal`, migration `…110000…` | unit (1,999.99 / 2,000.00 / rounding), API acceptance, web preview |
| R08 | PKR needs documented manual FX rate | DONE | FX rate + date + source required together (422) | unit + API acceptance |
| R09 | No internal PO approval workflow | DONE | No approve step; status label "Recorded (approved externally)"; audit metadata records external approval | `prompt25-po-auto-approve`, web label test |
| R10 | PO document fields (subject, quotation, delivery, terms, unit of measure, supplier code) | DONE | Header extras + `unitOfMeasure` + `vendors.supplier_code` | API acceptance (create with lines), typecheck/build |
| R11 | Posted invoices consume budget and contract; payments separate; no double counting | DONE | `budget-metrics.ts` (existing), `contract-financials.ts` | `budget-phase2-acceptance` (5), unit worked example, API acceptance (budget = search = contract) |
| R12 | Invoice contract derived from PO | DONE | 422 on mismatch; read-only UI field | API acceptance |
| R13 | Over-PO / over-contract posting reported | DONE (warning policy, D-09) | `postInvoice` warnings + audit | API acceptance |
| R14 | Quarterly maintenance every 3 calendar months | DONE | `calendar-months.ts`, `maintenance_schedules`, module + UI | unit (Jan 1, Jan 31, Nov 30 leap), API acceptance (advance, idempotency, end) |
| R15 | Unattended reminders (expiry + maintenance) | DONE | `shared/jobs/scheduled-jobs.ts` with advisory lock | unit gate; maintenance scan dedupe test; expiry tests unchanged |
| R16 | Global PO search fixes | DONE | DEF-001, DEF-002 | API acceptance + `po-search-hub`, web `po-search-fields`, E2E `po-search-hub.spec.ts` |
| R17 | Official XLSX templates intact | DONE (verified) | Unchanged; SHA-256 match | `official-templates-bootstrap` (fixed DEF-014), `prompt25-asset-official-export`, E2E `prompt26-official-movement-download` |
| R18 | RBAC on everything | DONE | server-side `requirePermission` on every new route | `phase08-new-endpoints-rbac` (4), existing RBAC suites |
| R19 | UI/UX button audit | DONE | `UI_BUTTON_AUDIT.md` | static inventory + mapped tests |
| R20 | Windows offline deployment, backup and restore | PARTIAL | Scripts reviewed; mandatory pre-migration backup; telemetry off; pinned build root | PowerShell parse checks; **not executed** (no client PC, no `pg_dump`) — see KNOWN_LIMITATIONS |
| R21 | Prevent automatic hosted deploys | DONE (static) | `netlify.toml` fail-closed ignore; `render.yaml autoDeploy: false` | review |
| R22 | Keep ORLEN red/white branding, no Guard House styles | DONE (static) | Only existing tokens/components used | build + E2E visual/responsive specs |
| R23 | No secrets / client data in logs or delivery | DONE | DEF-013 log redaction; ZIP exclusion list + scan | `log-redaction.test.ts`; `CHECKSUMS.txt` manifest |
| R24 | Reconcile `ORIGINAL_REFERENCE_ONLY` | BLOCKED | not supplied | KNOWN_LIMITATIONS |
| R25 | Real Windows client-PC UAT | BLOCKED | no client hardware | KNOWN_LIMITATIONS |
