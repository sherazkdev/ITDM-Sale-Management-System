# ITDMS frontend polish verification

The verified starting point was `192e26b03c401f77fc236443752512f2107f3777`. The existing `apps/web/next-env.d.ts` edit was excluded from the checkpoint.

## Findings and changes

- At 320 by 360 in Edge, the Inventory Forms Edit Picker had a 315 px viewport for 420 px of content. Its record area was 12 px high and the footer was clipped. The existing picker now has a minimum record area and a scrollable short-screen fallback. Search and Record Type stack on phones and sit side by side on wider screens. The existing Actions menu uses the available viewport height.
- Record headers, breadcrumb paths and shared detail fields now wrap long text. Actions and numbered pagination can wrap onto another line. Wide tables keep their existing internal horizontal scrolling.
- Support forms and progress entry use the shared required markers, labels and native selects. Invoice selects use the same control. Invoice calculated values use the existing detail field presentation with their original amounts, labels and currency.
- The JSON report preview wraps long values and scrolls within the dialog while its title and close control stay accessible.

The existing `ManagementActions`, `EditRecordPicker`, `PageHeader`, `FormField`, `NativeSelect` and `DetailField` components were reused. Existing search, form validation, record IDs, export schemas, permission predicates and financial logic were preserved. The audit findings and provisional [Budget decisions](../../BUDGET_PENDING_CLIENT_DECISIONS.md) still apply.

## Verification

| Check | Result |
| --- | --- |
| Full frontend suite | 122 passed in 26 files |
| API and frontend TypeScript | Both passed |
| Focused API regressions | 20 passed in 7 files, covering RBAC, Dashboard, Unicode Global Search, Inventory Forms, Invoice Record, Support, and established client corrections |
| Focused Microsoft Edge regression | Passed at 320 × 360. Verified search focus, single selection, Edit Selected, a visible footer action, Cancel, Escape, Close, and return of focus to Actions |

| Edge module | Actions and Edit Picker evidence |
| --- | --- |
| Employee Information | Add opened the employee form. Searching by the fixture's Employee ID opened its editor. The route can normalize after consuming the edit flag. |
| Inventory Details | Add opened the inventory form. The Fixed Assets and Consumables options located real fixtures and opened their existing editors. |
| Inventory Forms | Add returned to the existing form. The fixed-asset and consumable options opened their matching saved movement editors. |
| PO and LVO Forms | Both lists opened their correct Create and Edit routes with records selected by order number. |
| Annual Contracts | Add opened the contract form. The searched contract opened its modal editor on its canonical route. |
| Budget Allocations | Add opened Allocations. The selected allocation opened Summary & ledger and the existing authorized correction form. |
| Invoices Record | Add and Edit opened the existing forms for an eligible fixture invoice. |
| Support / Reporting | Add and Edit opened the matching complaint forms. A complaint submitted through the polished mobile form retained its entered value after reload. |

Management lists were exercised at 1440 px, 768 px and 320 px. Initial runs encountered Windows resource limits and two scratch-preview setup problems. Reruns used one frontend test worker and a fresh loopback preview. The UI tests use synthetic data. No existing database data or Docker resources were deleted. Two superseded local preview frontends were stopped to free memory.

The final Edge run also exercised Vendor Actions, the mobile JSON report dialog, Dashboard, Unicode Global Search, and the IT Staff invoice boundary. It recorded no uncaught application exceptions or HTTP 500s. The optional ORLEN logo still returns the pre-existing 404 in local review and the application uses its configured fallback. The polished review app is available at [local login](http://127.0.0.1:3043/login).

## Visual evidence

Before and after screenshots are local artifacts under `apps/web/.next/ui-polish-evidence`. The screenshots and temporary browser authentication state are excluded from Git.

## Files changed

- Shared management UI in `apps/web/src/components/common` — `EditRecordPicker.tsx`, `ManagementActions.tsx`, `PageHeader.tsx` and `Pagination.tsx`.
- Shared forms and detail presentation — `apps/web/src/components/forms/FormField.tsx`, `apps/web/src/components/ui/native-select.tsx` and `apps/web/src/components/crud/DetailRecordLayout.tsx`.
- Module UI — `apps/web/src/components/invoices/InvoiceRecordForm.tsx`, `apps/web/src/components/support/ComplaintForm.tsx`, `apps/web/src/app/(app)/support/[id]/page.tsx` and `apps/web/src/app/(app)/reports/page.tsx`.
- Regression — `apps/web/e2e/management-polish.spec.ts`.
