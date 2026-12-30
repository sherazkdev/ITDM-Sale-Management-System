# ITDMS client requirements final audit

The audit compares the eight management sections and Login Panel in the client’s `Software Requirements.docx` with the implementation at checkpoint `8e6948cf37c5671ea55e36d97e4442c2f6a16ef6` and the changes below. The original Word document was read locally from Downloads, SHA-256 `C7A87556A5E9BFEA82D1EC58DCA73151205D7BBDB1CB02DD61EB48E37989A394`. The latest explicit decisions in the audit brief and module instructions govern where they clarify the original. The existing decision registers record historical and provisional rules. They are used for provenance only.

**Status.** PASS indicates executed evidence for the behavior described. PARTIAL identifies incomplete coverage or a functional limitation. MISSING indicates absent required behavior. BLOCKED identifies a decision needed for final acceptance. NOT APPLICABLE identifies an input or behavior that does not apply, with the reason given. For derived or linked fields, direct Create/Edit input is NOT APPLICABLE. The matrix names the input or dependency that drives the displayed and exported values.

**Source paths.** Paths beginning with `apps/` are repository-relative. The field tables use the evidence scope defined at the start of each section. Report names refer to endpoints under `/api/v1/reports`. The standard JSON, CSV, XLSX and PDF path is `apps/api/src/modules/reports/report.service.ts` with its route and controller siblings. Only specifically inspected exported values are counted as verified.

## A. Login Panel

| Requirement | Result | Evidence |
| --- | --- | --- |
| Login Panel | PASS | Local username/password, normal session-cookie login, redirect to Dashboard. Required credentials are submitted in a POST. See `apps/web/src/app/(auth)/login/page.tsx`, `apps/api/src/modules/auth` and `tests/http/auth-employees.test.ts` under the API. |
| Admin User complete write | PASS | The seeded local administrator exercised guarded writes across domains using existing permission checks. Existing lifecycle and integrity guards still apply to Admin. |
| Normal User limited rights | PASS | `security-baseline-rbac.test.ts`, `rbac-isolation.test.ts`, `prompt25-finance-rbac.test.ts` and module tests exercise denied writes, personal fields, and protected financial routes. Existing roles and grants were preserved. |

Account management and external authentication sign-off are tracked in [client confirmations](CLIENT_PENDING_CONFIRMATIONS.md). The historical concern about credentials appearing in a URL remains a release finding to reconcile with the currently observed POST flow. It is separate from verification of the current normal login route.

## B. Employees Information

Prisma `Employee` and `Department`. Editors and detail under `apps/web/src/app/(app)/employees`; API under `apps/api/src/modules/employees`; report `employees`. Evidence includes API `employee-management.test.ts` and the Employee Edge specification. Personal contact, CNIC, DOB, gender and address are protected by existing employee personal-data permissions.

| Requirement | Result | Database, input, view and report mapping |
| --- | --- | --- |
| Employee ID | PASS | employeeNumber, unique business identifier |
| Name | PASS | fullName |
| Department | PASS | departmentId and legacy department label, normalized department lookup |
| Designation | PASS | designation, also read in movement reports |
| Position Package | PASS | positionPackage, Approved or Not Approved |
| Joining Date | PASS | joiningDate |
| Personal Contact Number | PASS | personalPhone, separate restricted value |
| Official Contact Number | PASS | officialPhone, synchronized legacy contactNumber |
| Personal Email ID | PASS | personalEmail, separate restricted value |
| Official Email | PASS | officialEmail, synchronized legacy email |
| Date of Birth | PASS | dateOfBirth, restricted date-only profile value |
| Gender | PASS | gender, preserves legacy value during unrelated edits |
| Address | PASS | address, restricted |
| CNIC, separately confirmed | PASS | cnicNumber, digits normalized and displayed in 5-7-1 groups, duplicate check and permission redaction |

## C. Invoices Record

Prisma `Invoice`, `PurchaseOrder`, `InvoicePayment` and `BudgetTransaction`. UI routes `apps/web/src/app/(app)/invoices` and `apps/web/src/components/invoices/InvoiceRecordForm.tsx`. API and calculations under `apps/api/src/modules/invoices`. Report `invoices`. Evidence `invoice-record.test.ts`, `invoice-list-filters.test.ts`, `wave2-finance.test.ts` and `finance-and-concurrency.test.ts`.

| Requirement | Result | Database, input, view and report mapping |
| --- | --- | --- |
| Invoice Date | PASS | invoiceDate, date-only in record and report |
| Invoice Number | PASS | invoiceNumber, duplicate handling |
| Invoice Amount | PASS | invoiceAmount, Decimal and linked currency |
| PO/LVO/SO Number | PASS | purchaseOrderId for PO/LVO and serviceOrderNumber for external SO, no synthetic PO |
| Total Value | PASS | derived invoice total in invoice currency |
| Remaining Value | PASS | derived invoice-currency outstanding from settlement amounts, unknown legacy settlement stays blank |
| Total Paid Value | PASS | derived invoice-currency payment total, separate from USD ledger amounts |
| Plant (P001/P002) | PASS | validated plant and linked-order fallback |
| Account Assignment Category | PASS | manual invoice value with linked-contract fallback |
| GL/Cost Center | PASS | invoice value with linked-order fallback |
| Order/Network | PASS | invoice value with linked-order fallback |
| Invoice Status (Paid/Under Process/Hold) | PASS | Hold flag plus settlement-derived Paid, Under Process before full settlement |
| Remarks | PASS | remarks |

## D. Inventory Details

Prisma `Asset`, `NonAssetStockItem`, `AssetCategory`, `PurchaseOrder` and `PurchaseOrderLine`. UI under `apps/web/src/app/(app)/assets`. API `apps/api/src/modules/assets/asset-inventory-details.ts` and `apps/api/src/modules/non-asset-stock`. Reports `inventory` and `asset-register`. Evidence `inventory-details.test.ts`, frontend `inventory-identifier.test.ts`, and the Inventory Details Edge specification.

| Requirement | Result | Database, input, view and report mapping |
| --- | --- | --- |
| Items Type (Software/Hardware) | PASS | itemType for both inventory models, existing software licences remain separate |
| Category (Fixed Asset/Consumable Items) | PASS | model discriminator, fixed assets individually tracked and consumables quantity-based |
| Subcategory (Dropdown List) | PASS | dynamic category picker, existing options and custom entry, see client list below |
| Make/Brand | PASS | make |
| Model | PASS | model |
| Serial Number/Part Number/IMEI Number | PASS | serialNumber or itemIdentifier with category-derived label, unknown categories show Identifier, editing preserves stored text |
| Description | PASS | description or stock notes, report includes long values |
| SAP Assets Code / IT Inventory Code | PASS | assetCode or stockCode |
| PO Number | PASS | links to existing order, and for fixed assets reconciles any order line link, missing stays blank and conflict flagged |
| Item Value/Price | PASS | purchaseCost, restricted in views and exports |
| Date of Purchase | PASS | purchaseDate |
| Location | PASS | currentLocation, manually entered |

## E. Inventory Forms

Prisma `AssetMovementDocument`, `AssetMovementDocumentLine`, `AssetTransaction` and `NonAssetStockMovement`, linked to stock/asset, actor, and employee. UI `apps/web/src/app/(app)/asset-issuance` and `apps/web/src/components/inventory/InventoryMovement{Form,View}.tsx`. API modules `apps/api/src/modules/asset-movements` and `apps/api/src/modules/non-asset-stock`. Reports `asset-movements` and `non-asset-stock-ledger`. Evidence `inventory-forms.test.ts`, `inventory-form-corrections.test.ts`, stock concurrency tests, and the Inventory Forms Edge specification.

| Requirement | Result | Database, input, view and report mapping |
| --- | --- | --- |
| Type (Issuance/Return Form) | PASS | documentType or movementType, same form screen |
| Location (Islamabad Branch/RPF/Portable Well) | PASS | movement location, free entry under clarified dynamic-location rule, item location available as fallback |
| Employee ID | PASS | employee.employeeNumber, linked |
| Department | PASS | recorded department, employee department fallback |
| User Name | PASS | employee.fullName |
| Designation | PASS | employee.designation |
| Items Name | PASS | assetName or itemName |
| Description | PASS | asset/PO-line description or item notes |
| Asset Code | PASS | assetCode for serialized items and stockCode for consumables |
| Items Condition | PASS | transaction or movement conditionNotes, corrections preserve custody and ledger |
| Issued By | PASS | recorded operator on issue and holder on return |
| Issuance Date | PASS | occurredAt or stock movement createdAt, recorded transaction date |
| Received By | PASS | holder on issue and recorded operator on return |
| PO relationship, separately confirmed | PASS | fixed asset link or stock purchaseOrder, reused in selection, saved view and reports |

## F. PO/LVO Forms

Prisma `PurchaseOrder`, `PurchaseOrderLine`, `Vendor`, and requisitioner `Employee`. UI `apps/web/src/app/(app)/{purchase-orders,low-value-orders}` and `apps/web/src/components/orders`; API `apps/api/src/modules/purchase-orders`. Detailed report `purchase-orders?detail=lines`. Evidence `po-lvo-forms.test.ts`, `procurement-flow.test.ts` and the PO/LVO Forms Edge specification.

| Requirement | Result | Database, input, view and report mapping |
| --- | --- | --- |
| Type (LVO/PO/PR) | PASS | explicit PO or LVO, standalone PR entry NOT APPLICABLE per clarification |
| OPEX/CAPEX | PASS | expenseType |
| Order Date | PASS | poDate |
| Plant (P001/P002) | PASS | plant |
| PO/LVO Number | PASS | poNumber, unique order reference |
| PR Number | PASS | prNumber, reference text |
| Contractor/Supplier | PASS | vendorId relationship, report vendor name |
| Material/Service | PASS | lineType, report materialOrService |
| Requisitioner | PASS | requisitionerId employee relation |
| Description | PASS | line description |
| UoM | PASS | line unitOfMeasure |
| Quantity | PASS | line quantity, Decimal |
| Unit Price | PASS | line unitPrice, Decimal |
| Currency | PASS | order currency, previous classification threshold does not recalculate type |
| Total Price | PASS | Decimal lineSubtotal and order totalAmount |
| G/L Account or Cost Center | PASS | glAccountOrCostCenter |
| Order/Network | PASS | orderNetwork |
| Approved By | PASS | manual approvedBy text |

## G. Annual Contracts

Prisma `Contract`, `Department`, `Employee`, and vendor/order relationships. UI under `apps/web/src/app/(app)/contracts` plus `apps/web/src/components/forms/ContractAssignments.tsx`. API `apps/api/src/modules/contracts`, report `contracts`. Evidence `annual-contracts.test.ts`, including exact Decimal/currency and JSON/XLSX/PDF cell checks, and contract-related integration tests.

| Requirement | Result | Database, input, view and report mapping |
| --- | --- | --- |
| Contract Number | PASS | contractNumber, unique |
| Contract Date | PASS | startDate |
| Contract Duration | PASS | calculated day count from start and expiry |
| Contract Expiry Date | PASS | expiryDate, validates chronological order |
| Remaining Time (days) | PASS | computed calendar days, zero at or past expiry |
| Contract Value | PASS | contractValue Decimal, currency stored separately |
| Remaining Value | PASS | derived from linked posted invoices, mixed currency unavailable with explicit reason |
| Total Paid Value | PASS | linked invoice/payment totals with currency buckets as applicable |
| Plant (P001/P002) | PASS | plant |
| Budget Head | PARTIAL | Saved free-text classification in Create, Edit, View and Report. Allocation rows also hold provisional text. An authoritative shared catalog or individual allocation link depends on the pending Budget Head decision. |
| Contract Account Assignment Category | PASS | manual accountAssignmentCategory |
| Department Name | PASS | departmentId, department display name |
| End User Name | PASS | endUserId, employee name |

## H. Budget Allocations Details

Prisma `FinancialYear`, `BudgetAllocation`, `BudgetTransaction`. UI `apps/web/src/app/(app)/budgets/page.tsx`; API `apps/api/src/modules/budget`; report `budget-utilization`. Evidence `budget-allocation-details.test.ts`, `budget-phase2-acceptance.test.ts` and `invoice-record.test.ts`. See [Budget pending decisions](../../BUDGET_PENDING_CLIENT_DECISIONS.md).

| Requirement | Result | Database, input, view and report mapping |
| --- | --- | --- |
| Budget Category (OPEX or CAPEX) | PASS | budgetCategory validation |
| Budget Heads | BLOCKED | budgetHead text classification pending individual-limits decision |
| Total Budget USD | PASS | allocatedAmount Decimal in USD |
| Total Budget PKR | PASS | allocatedAmount times manually entered pkrPerUsd, blank when rate absent |
| Total Budget Zloty | PASS | allocatedAmount times manually entered plnPerUsd, blank when rate absent |
| Allocate For (Items) | BLOCKED | allocateFor text, Items versus Items and Services remains pending |
| Total Utilization (interlink with paid invoices and LVO/PO) | BLOCKED | posted commitment once and separate actual payments verified locally, paid-only wording needs approval |
| Remaining Value | BLOCKED | USD allocation minus provisional utilization, arithmetic verified and utilization trigger pending |

## I. Support/Reporting

Prisma `SupportComplaint` and `ComplaintProgress`, requester and assignee employee FKs and department FK. UI `apps/web/src/app/(app)/support` and `apps/web/src/components/support/ComplaintForm.tsx`; API `apps/api/src/modules/support`; report `complaints`. Evidence `support-complaints.test.ts` and frontend validation tests. Current complaint permissions derive from Maintenance read/write and existing contact-read permissions.

| Requirement | Result | Database, input, view and report mapping |
| --- | --- | --- |
| Complain Number | PASS | complaintNumber unique, concurrent duplicate rejected |
| Complain Date | PASS | complaintDate, calendar validation and progress chronology |
| Request By (Employee Detail – Name, Contact Number, Location) | PASS | Linked requester name and permission-gated official contact. Employee-based location is NOT APPLICABLE because the Support brief requires it only if stored, and the Employee model has no location field. Complaint Location is recorded separately. |
| Location (Islamabad/RPF/Portable Well) | PASS | location enum, options validated |
| Department | PASS | departmentId, defaults from active requester department where applicable |
| Complain Type | PASS | manual complaintType |
| Job Assigned To | PASS | assigneeId, active employee lookup |
| Status (Under Process/Close) | PASS | status enum, closing requires actual Solved On date |
| Solved On | PASS | solvedOn, must be on or after the complaint date |
| Solution Detail | PASS | solutionDetail |
| Daily Progress on Complain If Not Close | PASS | dated related progress entries only while Under Process, close preserves history |

### Inventory default subcategories

Laptop, Desktop, Cellphone, LED Display, Wireless Combo Set, Wireless Mouse, Portable SSD, Portable HDD, Portable DVD, USB Flash, Backpack, Carrying Case, Desktop Telephone Sets, Switches, Firewall, Routers, APs, Cameras, Face Station, Power Cable, HDMI Cable, VGS Cable, Display Cable, Printers, UPS, Power Adaptor, Patch Cord, DVD-R, CD-R, HP Toners, Xerox Toners, VHF, and System Software. The existing identifier map supplies the approved UI labels. System Software appears as a selectable default and uses the generic Identifier field. A licence key stays in the existing Software Licences workflow.

## Operations

| Module | Client operation | Result | Verification and guard |
| --- | --- | --- | --- |
| Employees | Add | PASS | Full synthetic employee fixture, validation, normalized department, CNIC uniqueness and privacy. |
| Employees | Edit | PASS | Partial update preserves unrelated fields and legacy values. The existing Employee ID is read-only in Edit. |
| Employees | View | PASS | Authorized profile and restricted directory/detail responses. |
| Employees | Report | PASS | Personal-field redaction and representative profile data checked in JSON, CSV, XLSX and extracted PDF text, including CNIC, contact fields and a multiline address. CSV protects formula-like values with an apostrophe. |
| Invoices | Add | PASS | Existing PO/LVO or external SO, reference validation and Decimal amount. |
| Invoices | Edit | PASS | Eligible drafts editable. Posted/history-linked changes remain guarded and existing correction restrictions apply. |
| Invoices | Delete | PASS | Eligible drafts deleted. Linked or posted records blocked. |
| Invoices | View | PASS | Settlement and accounting readbacks. Partial and full payments, Hold and remaining balances exercised. |
| Invoices | Report | PASS | JSON and XLSX record checks, selected PDF values and CSV settlement values. |
| Inventory Details | Add | PASS | Fixed asset and consumable, dynamic metadata and persistent links. |
| Inventory Details | Edit | PASS | Classification and identifier edits preserve values, balances and custody. |
| Inventory Details | View | PASS | Fixed and consumable persisted context, blank/conflicting PO, limited financial read. |
| Inventory Details | Report | PASS | Metadata rows and XLSX/PDF identifier and long-description checks. |
| Inventory Details | Write Off | PASS | Status and quantity changes use existing custody and stock guards. |
| Inventory Forms | Create | PASS | Shared screen, fixed and consumable issue/return, stock partial return and over-return rejection. |
| Inventory Forms | Edit | PASS | Eligible corrections preserve transactions and exact stock chronology. |
| Inventory Forms | Delete | PASS | Permitted reversal restores custody or balances. Later dependencies block deletion and voided history remains auditable. |
| Inventory Forms | View | PASS | Authoritative saved movement, item, employee, context and linked PO. |
| Inventory Forms | Report | PASS | Actual operational row data and controlled fixed-asset workbooks checked. Full desktop Excel print sign-off remains separate from workbook content tests. |
| PO/LVO | Create | PASS | Explicit PO and LVO with exact line totals. |
| PO/LVO | Edit | PASS | Header and line edits on eligible orders, linked financial fields and line changes blocked where required. |
| PO/LVO | Delete | PASS | Eligible deletion and audit verified. Asset/line, invoices and documents protect dependencies. |
| PO/LVO | View | PASS | Header, line and linked-record views. |
| PO/LVO | Report | PASS | Detailed exports through the UI/report query, legacy header-only API behavior retained. |
| Annual Contracts | Create | PASS | Valid dates and Decimal value, assignments and vendor relation. |
| Annual Contracts | Edit | PASS | Explicit replacement amount on currency correction, payment, order and budget records checked unchanged. |
| Annual Contracts | View | PASS | Timing, paid currency buckets and remaining availability. |
| Annual Contracts | Report | PASS | JSON, CSV, XLSX and PDF representative values and permission gates checked. |
| Budget Allocations | Create | PASS | USD allocation and manual display rates. |
| Budget Allocations | Edit | PASS | Existing permission and audit reason required, Decimal and nullable display rates persist. |
| Budget Allocations | Status | BLOCKED | Local Summary & ledger exists. Client still needs to confirm its meaning and whether it satisfies Status. |
| Budget Allocations | Report | BLOCKED | Current behavior is reportable and verified. Utilization trigger remains provisional. |
| Support/Reporting | Create New | PASS | Unique complaint number, active linked employees, location validation. |
| Support/Reporting | Edit | PASS | Field corrections and chronology validation. |
| Support/Reporting | View | PASS | Saved status, links, contact visibility and progress history. |
| Support/Reporting | Status | PASS | Under Process and Close, actual date required, progress blocked after close. |
| Support/Reporting | Report | PASS | JSON, CSV and XLSX saved fields plus extracted PDF location, requester, contact, status, solution date, solution and progress from a browser-created fixture. Restricted contacts verified separately. |

The shared Actions dropdown and single-record picker are in `apps/web/src/components/common/ManagementActions.tsx`, `apps/web/src/components/common/EditRecordPicker.tsx` and `apps/web/src/lib/domain/edit-record-sources.ts`. The audit exercised picker search, disabled Edit before selection, the selected record indicator, and navigation or in-place edit on the tested management pages. The existing permission predicates still control which menus, records and actions are available. Financial corrections use the existing correction permission.

## Relationship integrity and business decisions

| Link | Evidence and outcome |
| --- | --- |
| Employee → Department | Employee profile relation and synthetic department fixture. Existing legacy department text remains readable. |
| Employee → Inventory Form | Employee-specific return eligibility, saved holder data, staff privacy redaction and blocked unsafe reversal. |
| Inventory → PO/LVO | Asset header and line reconciliation, conflict flag, and consumable PO link. Both forms and reports consume existing links. |
| Vendor → Contract → PO/LVO | Vendor consistency checks, contract order list, and order-hub readbacks. No separate PR records are created. |
| PO/LVO → Invoice → Payment | Reports use Decimal settlement in invoice currency, validate linked orders and preserve posting/deletion guards. External SO uses its own reference. |
| Invoice → Budget | Commitment and payment are separate ledger events. Duplicate posting and overpayment are rejected in the exercised scenarios. A payment does not take a second commitment. Utilization at posting is provisional. |
| Contract → Budget Head | Contract stores the client-facing head label. Invoice utilization follows existing financial allocation IDs. A label is not a foreign key to an allocation or an individual limit. |
| Support → Employee and Department | Active validation, restricted contacts, department link and blocked orphaning of requester records. |
| Global Search → linked records | Permission-filtered results and PO hub. Missing optional relationships render safely. UTF-8 Unicode regression and legacy handling preserved. |

The five Budget questions remain **PENDING CLIENT CONFIRMATION**. Budget Head classification versus individual limits, the meaning of Status, Items versus Items and Services, the over-budget rule, and paid-only versus posting-based utilization are listed in the [Budget decision register](../../BUDGET_PENDING_CLIENT_DECISIONS.md). The current warnings and ledger semantics were preserved. The Support implementation brief explicitly qualifies employee-based location with “if stored.” The complaint Location is verified independently.

Confirmed clarifications used here include PR as a reference, Approved By as manual text, dynamic inventory subcategories and manual locations, category-based identifier labels, and reuse of existing PO and asset links. Contract currency safeguards and current RBAC are preserved. No new approval flow, status, SLA, or financial policy was introduced.

## Fixes during this audit

1. The consumable movement form and saved view now render the existing stock item PO reference. The stock ledger adds `poNumber` to JSON, CSV, XLSX and PDF, including a blank for unlinked stock. A fresh failing regression reproduced the omission before the fix. The operational movement PDFs use the existing paginated wide-table renderer to keep long references and fields readable. Controlled official workbooks use their original export path and retain their original layout.
2. Inventory Details now includes System Software in its default subcategory picker. The regression failed before the change. The option uses the existing generic Identifier label and leaves licence behavior intact.

Changed implementation and tests are `apps/api/src/modules/reports/report.service.ts`, `apps/api/tests/http/inventory-forms.test.ts`, `apps/web/src/components/inventory/InventoryMovementForm.tsx`, `InventoryMovementView.tsx` and `InventoryMetadataFields.tsx` in that directory, `apps/web/src/lib/domain/inventory-identifier.ts`, `apps/web/tests/inventory-identifier.test.ts`, and `apps/web/e2e/inventory-forms.spec.ts`. No new migration or permission change was required.

## Technical verification

| Check | Result |
| --- | --- |
| Full API suite | 203 passed across 62 files on fresh UTF-8 PostgreSQL. Includes RBAC, Dashboard, linked PO search, money/settlement/concurrency and all audited domain regressions. |
| Full frontend suite | 122 passed across 26 files, including the added default subcategory regression. |
| TypeScript | API and frontend passed. |
| Legacy Unicode | 1 passed on a separate WIN1252 database. Urdu and emoji produce the documented validation response on that encoding and match real data on UTF-8. |
| Schema and migration history | `prisma validate` passed. All 30 existing migrations applied to the fresh browser database. `prisma migrate status` reported it up to date. No new migrations. |
| Official workbooks | Both supplied template SHA-256 values matched the configured approved hashes. The API compared original labels and merges with both generated files and checked persisted transaction content. |

An initial API run omitted the workbook environment settings and failed its template assertion. The final rerun configured the approved files and passed every test. Before the two fixes, the new PO export and System Software tests failed at the intended assertions.

Sample content checks compared JSON rows against parsed CSV and Excel cells and inspected extracted PDF text for Employee, Support, both movement registers, Inventory Details, detailed PO/LVO, Contracts and Budget. Invoice JSON, CSV and XLSX values were read before removing the eligible Edge test draft. The API Invoice Record regression also checked text in the generated invoice PDF. The existing Excel print/sign-off requirement remains separate.

Microsoft Edge 159 verified normal login, Dashboard desktop and mobile layout, Unicode search, and the Inventory Forms navigation round trip. Browser runs covered Employee profile entry, CNIC typing/paste and preservation, editing and protected removal, Inventory Details fixed/consumable CRUD and write-off, identifier switching, both movement types and their reports, safe movement corrections and reversals, PO/LVO create/edit/view/report and dependency-safe deletion, linked PO search, invoice draft handling, annual contract editing, budget allocation summary/correction, and complaint progress and closing.

All 13 selected Edge scenarios passed across the initial run and targeted reruns. The first batch recorded 7 passes and 6 failures. The Employee, fixed-asset Form and both PO/LVO scenarios passed on sequential reruns after timeout failures. Both official workbook scenarios passed with the isolated browser session and API origin supplied explicitly. Other Playwright specs, visual captures and staging or production UAT were outside the executed selection.

### Data preservation and preview

Write-capable tests used newly initialized loopback PostgreSQL databases. The browser data is in `itdms_e2e_client_final_audit` on its dedicated loopback database port. Earlier isolated review records were read successfully after changes, including issuance 1 and stock movement 4, and the existing Unicode preview still returned the linked PO search fixture. No existing database encoding was changed. No client data, attachments, backups, or Docker resources were changed or removed. Existing `apps/web/next-env.d.ts` remains outside the checkpoint.

Preview links are [Login](http://127.0.0.1:3039/login), [Dashboard](http://127.0.0.1:3039/dashboard), [Global Search](http://127.0.0.1:3039/search), [Inventory Forms](http://127.0.0.1:3039/asset-issuance), [Inventory Details](http://127.0.0.1:3039/assets), [Reports](http://127.0.0.1:3039/reports), and [API readiness](http://127.0.0.1:3036/api/v1/health/ready).

### GitHub checkpoint and local acceptance

The source changes are in commit `fceed00209a36f037a0a28ca7489e0b7c8f76866` on the separate [client requirements audit backup branch](https://github.com/sherazkdev/ITDM-Sale-Management-System/tree/backup/client-requirements-final-audit-2026-12-30). The branch tip also includes this audit. Prior backup and release refs were compared before and after the normal push.

Login and the exercised Employee, Invoice, Inventory Details, Inventory Forms, PO/LVO and Support workflows are ready for local technical acceptance. The implemented Annual Contract workflows are reviewable with the current text Budget Head. Budget Allocations is ready for provisional local review, subject to the documented client decisions. This audit grants no production release approval.

### Release limitations

The audit covers isolated local data and authorized test accounts. Client approval is still required for provisional Budget policies and any future shared Budget Head model. Production data, migration history, operational restore, client-role sign-off and desktop Excel print approval remain outside this verification. Full Unicode on existing WIN1252 installations requires a separately planned migration. No production deployment was performed.
