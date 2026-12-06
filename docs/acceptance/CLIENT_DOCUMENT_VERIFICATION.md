# Original client document verification

2026-12-06: strict original-vs-generated checks found ExcelJS toggled useFirstPageNumber false->true. Source corrected; API5 HTTP Issuance/Return2/2 PASS:25 rows/4 columns, labels, styles, merges, row heights, column widths, full page setup, asset codes/names/date/sender/receiver match. Both original workbooks have0 formula cells; no calculations inferred. Desktop opening/printing is **NOT RUN**. Evidence official-workbook-api5-gates.log and official-workbook-http-gates.json.

Confidentiality review now confirms the two baseline requirements PDFs are available in public remote main, matching tracked hashes, from initial607d793. They contain internal requirements/schema and named-author metadata, not observed populated records/credentials. See SECURITY_AND_WINDOWS_FINAL_GATES_2026-12-06.md for owner-controlled remediation; originals and Git history untouched.

Latest checkpoint: six external originals still available; clarification PDF still absent. Issuance/Return SHA256 values rechecked unchanged (`.reference/original-workbook-hashes-final.json`). Prior generated workbook structural/value evidence is retained without redundant suite rerun. Excel desktop registration not visible; actual opening/print pagination remains BLOCKED. D-09 (invoice over PO/contract values) and D-15 (missed-reminder catch-up) require client decisions. No test outcome substitutes for those decisions.

Git qualification: newly supplied originals were not added. Two baseline requirement PDFs already existed under `requirements/`; their confidentiality/history treatment needs owner review. They were not deleted or rewritten and are excluded from runtime packaging. See WINDOWS_DELIVERY_READINESS.md; blanket claims that Git contains no client references would be incorrect.

All six originals were read from `D:\ITDMS-Client-References` before application implementation. Original PDFs, extracted private details, workbooks and private images are not included in Git.

| Original | Inspection and comparison | Result / remaining gate |
|---|---|---|
| ITDMS_Background_Objective.pdf | Four pages read: seven linked modules, manual asset codes, unified retrieval, controlled forms, RBAC/audit/backups and internal browser deployment. Existing architecture uses shared PostgreSQL/Prisma relationships. Flexible search supersedes PO-only UX. | Source read PASS; full client/application acceptance BLOCKED by browser and deployment gates. |
| ITDMS_Database_Structure.pdf | Four pages read; all 13 proposed entities represented. FK relationships, multi-line orders, multiple invoices and append-only movement/finance history present. Category table retained while later UI rejection takes precedence. Original employee fields include employee_number, not a separate registration identifier. | Source/schema comparison PASS; no destructive migration. D-09/D-15 remain unresolved. |
| ITDMS_PO_3000005215.pdf | Three pages read. Title is Service Order; USD 20,630.50, four numbered service positions (10–40), quotation, work-completion/services-location fields and multi-page terms. Supplier SAP code belongs to vendor. Header and terms contain differing delivery dates/tax wording; no generalized policy inferred. | Source structure PASS; matching input/API fields implemented; browser and faithful branded print comparison BLOCKED. |
| ITDMS_LVO_3000005590.pdf | One page read. Distinct Low Value Order, PKR 200,000, quotation/date, delivery period/location, AU quantity, installation/rigging description, separate discount/documentation/miscellaneous/packing/air/sea charge summary (N/A in sample). Inclusive-tax line wording conflicts with excluding-tax total label. | Distinct workflow/API persistence PASS in fixture tests; official print fidelity and interpretation of conflicting tax labels not claimed. No USD-threshold policy established by this sample. |
| ITDMS_Issuance.xlsx | ExcelJS opens original; worksheet Issuance, 25 rows/4 columns, merges B5:D5 and B7:D7, A4 portrait, scale 87, fit 1×1. Original delivery template is byte-identical. Generated XLSX parsed and compared with original labels, merges, fields and persisted movement data. | Structural/source verification PASS; latest strengthened value/style test tracked in final report. Microsoft Excel desktop open/visual pagination not executed. |
| ITDMS_Return.xlsx | Opens successfully with same dimensions/merges/page setup; title is INVENTORY Return, but worksheet remains Issuance and original labels include Issued By, Received By and Date of issuance. Delivery copy byte-identical. Labels preserved; transaction values use return date/direction. | Structural/source verification PASS; actual Excel desktop visual acceptance BLOCKED. |

Template SHA-256:

- Issuance: `ffc26c2f62b6fb8539f86b16517ea33bab458e9c9d73bd7b0ed894da19caeda4`
- Return: `d1dc5237d54fbd070d4073c340090849069dba6f3c54fe8942d9552093f7750d`

Generated value cells: D9 location, D11 department, D13 employee/designation, D15 items, D17 manual asset codes, D19 requester employee/department, D21 sender, D23 receiver, D25 transaction date. Return values reverse sender/receiver appropriately; printed labels are unchanged. Historical location/employee master snapshot fidelity across later master edits needs a separate reviewed migration; it is not proven by a single current-fixture download.

**Missing original:** `03_Client_Clarifications_Answered_2026-11-03.pdf` is unavailable in both authorized project trees and `D:\ITDMS-Client-References`. `README_FOR_CODEX.txt` is explicitly a secondary reference summary. Original-PDF verification is BLOCKED. External approvals, Asset/Non-Asset separation, official Excel forms, Excel reports, 60-day reminders, weekly backup and Windows/offline intent are taken from the latest user instructions, supported secondarily by the README, not attributed to a verified clarification PDF.

Updated evidence: strengthened original-template value/style/download tests completed successfully (8/8 targeted tests overall). Original PO page1 and original LVO page1 were also rendered and visually inspected; this does not establish generated branded-print fidelity.

## 2026-12-05 environment recovery checkpoint

Services/database unavailable in operator view; agent sees original stopped cluster. Recovery is BLOCKED pending literal-path reconciliation; no replacement initialized. New24-case gap suite typechecks but has not run. Clean Prisma generation and API compilation PASS. See ENVIRONMENT_RECOVERY_AUDIT_2026-12-05.md and REMAINING_GAPS_2026-12-05.md for exact findings, missing scenarios and document provenance blockers. Prior runtime PASS results are historical, not proof of current service availability.
