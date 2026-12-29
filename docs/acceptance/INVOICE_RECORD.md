# Invoices Record

Invoice Amount is the entered face amount. The existing invoice balance calls this the invoice total, exposed as Total Value in the register. PO or contract value is a separate linked amount. A separate invoice total would need a client definition before it could affect settlement or the budget.

Total Paid Value sums linked payments in the invoice currency. Remaining Value is the unpaid portion of the invoice total. A historical mixed-currency payment set requires reconciliation before an invoice-currency balance can be shown or another payment recorded. The existing recorded FX is used for USD reporting. Paid comes from full settlement. Hold and Under Process are operational statuses for unsettled invoices.

An invoice references an existing PO/LVO or one external SO number with the invoice currency. The external reference creates no PO, vendor or contract record. Invoice-level accounting values are optional. Where an override is absent, Plant, GL/Cost Center and Order/Network come from the linked order, and Account Assignment Category comes from its linked contract when available.

Draft editing and deletion use the existing invoice management permission. Invoice number, date and amount corrections use the existing financial correction permission and audit path. Posted records, settlement history and budget links block deletion. Linked documents also block deletion.

Budget utilization follows the owner's provisional posting-based decision. Payment records track actual expenditure separately. Client confirmation of the paid-invoice wording remains in the [Budget decision register](../../BUDGET_PENDING_CLIENT_DECISIONS.md).

The baseline Global Search edge-case regression returns HTTP 500 in `apps/api/tests/http/client-corrections.test.ts`. Invoice list and report search use invoice-specific filters. The Global Search failure remains open.
