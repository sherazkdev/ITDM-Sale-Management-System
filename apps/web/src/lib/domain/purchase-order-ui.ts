import type { StatusKind } from "@/components/common/StatusPill";

export const PO_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  /** Stored as APPROVED for compatibility; approval happens outside ITDMS (SAP / manual). */
  APPROVED: "Recorded (approved externally)",
  CANCELLED: "Cancelled",
};

export function poStatusToPill(status: string): StatusKind {
  switch (status) {
    case "DRAFT":
      return "draft";
    case "SUBMITTED":
      return "pending";
    case "APPROVED":
      return "active";
    case "CANCELLED":
      return "inactive";
    default:
      return "draft";
  }
}

/**
 * Client policy (handoff Phase 03): POs / LVOs are approved OUTSIDE ITDMS (SAP or manual sign-off).
 * ITDMS records the already-approved order — there is no in-app approval step or SAP integration.
 */
export const PO_AUTO_APPROVAL_MESSAGE =
  "Orders are approved externally (SAP / manual sign-off) before they are recorded here. ITDMS has no in-app approval step and no SAP integration — a saved order is ready for invoices and stock.";

export function purchaseOrderStatusLabel(status: string): string {
  return PO_STATUS_LABELS[status] ?? status;
}

export const ORDER_TYPE_LABELS: Record<string, string> = {
  LVO: "LVO",
  PO: "PO",
};

/** Classification rule shown next to the order-type badge. */
export const ORDER_TYPE_RULE_NOTE =
  "LVO = order total below USD 2,000; PO = USD 2,000 or more. Classified from saved line totals; non-USD orders need a manual FX rate (date + source).";

export const PO_SAP_EXTERNAL_APPROVAL_MESSAGE = PO_AUTO_APPROVAL_MESSAGE;

/** @deprecated use PO_AUTO_APPROVAL_MESSAGE */
export const D03_POLICY_MESSAGE = PO_AUTO_APPROVAL_MESSAGE;

export const PO_WORKFLOW_BLOCKED = true;

export const PO_SHOW_LEGACY_WORKFLOW_ACTIONS = false;

export function isPoComposableStatus(status: string | undefined): boolean {
  return status === "DRAFT" || status === "APPROVED";
}
