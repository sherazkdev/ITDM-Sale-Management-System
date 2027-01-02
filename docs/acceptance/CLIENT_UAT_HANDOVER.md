# ITDMS client UAT handover

**Approval status** · Awaiting client execution and sign-off.

Run these scenarios in the authorized UAT environment. Use the supplied synthetic fixtures or create records with a unique `UAT-` prefix, such as `UAT-EMP-01`, `UAT-ASSET-01`, and `UAT-PO-01`. Use example.test addresses, test phone numbers, synthetic identity values and demonstration amounts. Request UAT accounts through the environment owner. Keep credentials, personal data, production records and financial data from the client environment out of test notes, exports, and screenshots.

## Test order and expected results

Run Employee Information and Annual Contracts first, then PO/LVO, Inventory Details and Inventory Forms. Create the synthetic allocation before posting an invoice. Use the same USD 100.00 invoice and USD 40.00 first payment for the Budget and Invoice scenarios. Check the provisional Budget totals before recording the final payment. Use the synthetic employee records for Support / Reporting.

### 1. Employee Information

**Operations** · Add, Edit, View, Report.

**Fields** · Employee ID, Name, Department, Designation, Position Package (Approved or Not Approved), Joining Date, Personal and Official Contact Numbers, Personal and Official Email IDs, CNIC, Date of Birth, Gender, and Address.

1. Open **Employees → Actions → Add new employee**. Create a test employee in an existing test department. Fill the official and personal fields separately.
2. Search by ID, open the profile and reload it. Use **Actions → Edit** to change only the official contact number. Reopen the employee and verify the edit.
3. Try adding the same employee ID or synthetic CNIC to another record. Export the Employee register with a permitted account and compare it with the saved record.

**Expected** · The department link and existing employee ID are preserved. Unrelated fields stay populated. Duplicate values are refused. Personal fields appear only where the account has permission.

### 2. Annual Contracts

**Operations** · Create, Edit, View, Report.

**Fields** · Contract Number, Contract Date, Contract Duration, Contract Expiry Date, Remaining Time (days), Contract Value and currency, Remaining Value, Total Paid Value, Plant (P001/P002), Budget Head, Contract Account Assignment Category, Department Name, and End User Name. The existing vendor record links the contract to orders.

1. Create `UAT-CONTRACT-01` with a synthetic supplier, a start date before expiry, a test value such as USD 1,000.00, a plant, Budget Head label and employee assignment.
2. Edit an assignment, reopen the contract, and compare the dates, calculated duration, remaining days and assigned names.
3. Link an eligible PO and use the invoice and payment scenario below. Review contract remaining and paid values, and compare them with the Contracts export.

**Expected** · Dates are validated, assignment changes persist, and linked commitments and payments are reflected through the existing currency rules. Mixed-currency values without a valid aggregate show an explanation. The Budget Head remains a saved label pending the shared Budget Head decision.

### 3. PO/LVO Forms

**Operations** · Create, Edit, Delete, View, Report.

**Fields** · Type (PO or LVO, with PR as a reference), OPEX/CAPEX, Order Date, Plant (P001/P002), PO/LVO Number, PR Number, Contractor/Supplier, Material/Service, Requisitioner, Description, UoM, Quantity, Unit Price, Currency, Total Price, G/L Account or Cost Center, Order/Network, and Approved By.

1. Create a PO linked to the test supplier and contract. Add a material line with quantity 2 and unit price 12.34. Add a service line. Create a separate LVO with its own number and PR reference.
2. Reopen both orders, verify the selected type and totals, then edit an eligible reference on the PO. Search by order number and inspect linked records.
3. Delete a separate unused synthetic order. After linking the main PO to inventory or an invoice, verify the linked order is protected. Download the detailed report and compare line descriptions, quantities, prices, currency and accounting references.

**Expected** · The material subtotal is 24.68. Header and line totals agree. PO and LVO appear in their respective registers. PR is saved as a reference and Approved By as entered text. Order history and linked records protect deletion and edits that would break dependencies.

### 4. Inventory Details

**Operations** · Add, Edit, View, Report, Write Off.

**Fields** · Items Type (Software/Hardware), Category (Fixed Asset/Consumable Items), Subcategory, Make/Brand, Model, Serial Number/Part Number/IMEI Number, Description, SAP Assets Code/IT Inventory Code, PO Number, Item Value/Price, Date of Purchase, and Location.

1. Add a fixed asset using Laptop, a synthetic Serial Number and a manually entered test location. Link it to the synthetic PO or its supported line. Add a consumable using HDMI Cable and a synthetic Part Number.
2. Open Add or Edit and select Cellphone, then a new custom subcategory. Verify the IMEI Number and generic Identifier labels. On a disposable fixture, switch a category during Edit, then check that the saved identifier survives the change and reload.
3. Open the Inventory report and compare both item types. Check a fixture with no PO link. If the test environment has a prepared fixture with conflicting links, open it and verify the conflict indicator. Write off a separate eligible fixture and check the status or stock balance.

**Expected** · Subcategories can be selected or entered, and the identifier label follows the category without changing its value. Existing PO links populate automatically. Missing PO remains blank and a conflict is flagged. Custody and quantity safeguards apply to write-off. Software licence keys stay in the licence workflow.

### 5. Inventory Forms

**Operations** · Create, Edit, Delete, View, Report for Issuance and Return.

**Fields** · Type, Location, Employee ID, Department, User Name, Designation, Item Name, Description, Asset Code, Item Condition, Issued By, Issuance Date, and Received By. The linked PO is displayed when available.

1. Issue the fixed asset to the synthetic employee with a test location and condition. Reopen the saved form. Return the asset from the same holder and verify custody history.
2. Issue 5 units from a separate consumable fixture with 10 available, then return 2. Verify the balance is 7. Attempt to return more than the remaining outstanding quantity.
3. Edit the condition on a permitted movement. Try to reverse an older movement with a later dependent transaction. Delete or reverse only a separate eligible synthetic movement and verify its auditable history and corrected balance.
4. Export the fixed-asset issuance and return Excel forms and the asset and stock ledger reports. Check item, employee, operator, date, PO, quantities and condition against the saved forms. Review page and print layout in desktop Excel for sign-off.

**Expected** · Issued By and Received By reflect the people involved in each movement. Return eligibility matches the holder. The balance follows the ledger, excess returns are refused, and a permitted reversal preserves the history.

### 6. Budget Allocations

**Operations** · Create, Edit, Status, Report. Status and reported utilization use the provisional behavior below.

**Fields** · Budget Category (OPEX/CAPEX), Budget Head, Total Budget USD, Total Budget PKR, Total Budget Zloty (PLN), Allocate For, Total Utilization, and Remaining Value. PKR and PLN totals use manually entered display rates.

1. Select or add a synthetic financial year. Create a USD 1,000.00 CAPEX allocation with a test Budget Head and Allocate For text. Add demonstration units-per-USD rates for PKR and PLN.
2. Use an account with correction permission to edit a permitted allocation field and supply a reason. Reopen **Summary & ledger**. Verify the display totals and that the edit did not create utilization.
3. Post a synthetic USD 100.00 invoice to this budget. Record USD 40.00 as paid. Compare the summary with the Budget Utilization report.

**Expected under the provisional rule** · Posting commits USD 100.00 once, leaving USD 900.00. Payment shows USD 40.00 actual expenditure separately. A missing display rate leaves its currency total blank. Any approval of these rules must be recorded separately.

### 7. Invoices Record

**Operations** · Add, Edit, Delete, View, Report. Posting and payments are available under existing permissions and lifecycle guards.

**Fields** · Invoice Date, Invoice Number, Invoice Amount, PO/LVO/SO Number, Total Value, Remaining Value, Total Paid Value, Plant (P001/P002), Account Assignment Category, G/L Account or Cost Center, Order/Network, Invoice Status (Paid/Under Process/Hold), and Remarks.

1. Add `UAT-INV-01` for the synthetic PO. Review the linked accounting fields, edit remarks on the draft, toggle Hold, and reopen the record. Try a duplicate invoice number and an invalid fractional amount.
2. Post a USD 100.00 fixture to the test budget, record USD 40.00 paid, and check the USD 60.00 invoice balance. Pay the outstanding USD 60.00, verify Paid and a zero balance, and confirm that overpayment is refused.
3. Create a separate draft with an external SO reference and confirm the existing PO/LVO register gets no new order. Delete only an eligible draft. Check that the posted invoice cannot be deleted. Export the Invoices report and compare the settlement values and accounting references.

**Expected** · The linked references, status, values and remarks persist. Totals use the invoice currency. Draft changes follow existing eligibility, and posted history stays protected.

### 8. Support / Reporting

**Operations** · Create New, Edit, View, Status, Report.

**Fields** · Complaint Number, Complaint Date, Request By (employee name and authorized official contact), Location (Islamabad/RPF/Portable Well), Department, Complaint Type, Job Assigned To, Status (Under Process/Close), Solved On, Solution Detail, and Daily Progress while open.

1. Create `UAT-SUPPORT-01` for the synthetic requester with a location and an active assignee. Verify the department and official contact where permitted. Change an eligible field and reopen the record.
2. Add dated daily progress. Try closing without Solved On, then close with a valid date and solution. Verify previous progress is retained and new progress is refused after closure.
3. Filter by complaint number and compare the Support export with the saved record. Use an account lacking the contact permission to confirm restricted contact details are absent.

**Expected** · The requester and assignee links persist, dates follow the complaint timeline, and closure preserves prior progress. Employee-based location is only applicable when stored on the employee record. The complaint's own location remains available.

## Roles and access

| Account | Client check |
| --- | --- |
| Superadmin | Sign in, open all eight modules, and exercise authorized writes, reports and corrections. Confirm lifecycle and integrity guards still apply. |
| Manager | Verify authorized read access including existing finance views, and verify restricted finance edits or corrections are unavailable and denied. |
| IT Staff | Verify authorized inventory and custody tasks. Check that restricted financial amounts and privileged administration remain unavailable. |
| Restricted or signed-out user | Confirm protected pages require login and direct URLs and exports enforce the same permissions. Personal fields and attachments require the relevant grants. |

Use the roles provisioned for the UAT environment. Review any requested changes separately against the existing role matrix.

## Reporting checklist

Filter each register to synthetic records before export. Where the report offers them, compare JSON preview, CSV, XLSX and PDF with the saved record. Verify identifiers, dates, currency, Decimal totals, links, text wrapping and permission-based omissions. Confirm PO/LVO detail includes order lines. Compare both controlled movement workbooks in desktop Excel. Record any row-cap or filtering limitation separately from a missing field.

## Budget decisions for the client

| Client question | Current provisional behavior | Impact if the client chooses a different rule |
| --- | --- | --- |
| Are Budget Heads labels, a shared catalog, or individually limited allocations? | A classification on the allocation. Annual Contracts keep a saved Budget Head label. | A shared catalog or separate limits would change how records are classified, linked, validated and reported. |
| What must Budget Status represent? | Summary & ledger shows utilization and remaining value. | A separate lifecycle status would affect allowed transitions, permissions or report filters depending on the agreed meaning. |
| Is Allocate For limited to items? | Text can describe materials, items or services. PO/LVO context comes through the existing invoice ledger. | Item-only wording or an order-line requirement would change validation or require explicit order-line links. |
| What happens if posting exceeds the allocation? | The system warns and allows the existing posting workflow to continue. | A block or override would change posting eligibility and potentially require a permission and audit policy. |
| Should utilization be recognized at posting or payment? | A posted invoice commits the allocation once. Actual paid amounts are separate. | Paid-only utilization would change the timing, balances and reports for unpaid and partially paid invoices. |

## Known limitations and final approvals

- The five Budget rules and the shared Budget Head source for Annual Contracts await a client decision. Additional open finance and expiry-reminder decisions are in the [client confirmation register](CLIENT_PENDING_CONFIRMATIONS.md).
- The application uses local username/password accounts. Approve the client account and role matrix, financial correction authority, and any directory or SSO requirement.
- Approve the controlled movement workbook layout in desktop Excel and confirm desktop print requirements. The missing approved ORLEN asset currently uses a text fallback.
- Confirm deployment and backup operations with the responsible IT owner. Legacy WIN1252 databases need a separate authorized UTF-8 conversion for full Unicode support. [Technical deployment readiness](TECHNICAL_DEPLOYMENT_READINESS.md)
- If a real password previously appeared in a URL, the authorized account owner must rotate it. Revoke any session whose token was exposed. Coordinate review of affected browser histories, proxy logs and telemetry with IT without sharing the values.

## PASS / FAIL feedback

Mark each row **PASS** only when the actual result matches the expected result. Use **FAIL** for a mismatch and **NOT RUN** for a skipped or blocked check. Record the account role, synthetic record ID, steps, expected and actual outcome, and any sanitized evidence. The client records final approval separately after reviewing failures and pending decisions.

| Area | PASS / FAIL / NOT RUN | Tester and date | Synthetic record ID and notes |
| --- | --- | --- | --- |
| Login and role restrictions | | | |
| Employee Information | | | |
| Annual Contracts | | | |
| PO/LVO Forms | | | |
| Inventory Details | | | |
| Inventory Forms | | | |
| Budget Allocations under provisional rules | | | |
| Invoices Record | | | |
| Support / Reporting | | | |
| Excel/PDF reports and official workbook print layout | | | |
| Client sign-off and unresolved decisions | | | |
