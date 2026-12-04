import { apiGet } from "./client";

export type PoSearchResult = {
  purchaseOrder: {
    purchaseOrderId: string;
    poNumber: string;
    poDate: string;
    currency: string;
    status: string;
    validUntil: string | null;
    /** Phase 03 — "LVO" (< USD 2,000) | "PO" (>= USD 2,000) | null (no lines / FX rate missing). */
    orderType: "LVO" | "PO" | null;
    /** Hidden (undefined) without invoice-finance permission. */
    usdEquivalentAmount?: string | null;
    classificationBasis: "USD_TOTAL" | "MANUAL_FX" | "NO_LINES" | "FX_REQUIRED";
    vendorId: string;
    contractId: string | null;
    vendor?: { vendorId: string; vendorName: string };
    contract?: {
      contractId: string;
      contractNumber: string;
      expiryDate: string | null;
      status: string;
    } | null;
    lines: Array<{
      purchaseOrderLineId: string;
      lineNumber: number;
      description: string;
      quantity: string;
      unitPrice: string;
      lineSubtotal: string;
    }>;
    invoices: Array<{
      invoiceId: string;
      invoiceNumber: string;
      invoiceAmount: string;
      paymentStatus: string;
    }>;
    assets: Array<{
      assetId: string;
      assetCode: string;
      assetName: string;
      /** API field is assetStatus (DEF-002 — was read as `status`, rendering blank). */
      assetStatus: string;
      /** API field is purchaseCost; null without assets.financials.read. */
      purchaseCost: string | null;
    }>;
  };
  /** Non-asset stock linked to this PO (quantity-based inventory). */
  nonAssetStockItems: Array<{
    stockItemId: string;
    stockCode: string;
    itemName: string;
    itemType: string | null;
    unitOfMeasure: string;
    /** Registered / on-hand quantity (schema: quantityOnHand). */
    quantityOnHand: string;
    /** Available quantity from movement ledger (D09). */
    quantityAvailable: string;
    quantityAvailableNote: string;
    purchaseOrder?: { purchaseOrderId: string; poNumber: string } | null;
  }>;
  expiryDates: {
    contractExpiry: string | null;
    poValidUntil: string | null;
    note: string;
  };
  supportingDocuments: {
    purchaseOrder: StoredDocumentSummary[];
    contract: StoredDocumentSummary[];
  };
  invoiceFinancials: Array<{
    invoiceId: string;
    invoiceNumber: string;
    invoiceAmount: string;
    paymentStatus: string;
    paidTotal: string;
    outstanding: string;
    paymentCount: number;
  }>;
  movements: Array<{
    transactionId: string;
    transactionType: string;
    transactionDate: string;
    asset?: { assetCode: string; assetName: string };
    employee?: { employeeNumber: string; fullName: string } | null;
  }>;
  maintenance: Array<{
    maintenanceId: string;
    maintenanceType: string;
    status: string;
    requestDate: string;
    completionDate: string | null;
    scheduleId: string | null;
    asset?: { assetId: string; assetCode: string; assetName: string } | null;
  }>;
  /** Phase 05 — quarterly (calendar-month) schedules on this PO or its contract. */
  maintenanceSchedules: Array<{
    scheduleId: string;
    title: string;
    intervalMonths: number;
    nextDueDate: string;
    lastCompletedDate: string | null;
    status: string;
    dueState: "OVERDUE" | "DUE_SOON" | "SCHEDULED" | "INACTIVE";
  }>;
  softwareLicenses: Array<{
    licenseId: string;
    softwareName: string;
    expiryDate: string | null;
    status: string;
  }>;
  budget: {
    allocations: Array<{
      budgetId: string;
      budgetCategory: string;
      yearName: string;
      currency: string;
      allocatedAmount: string;
      /** Whole allocation, same rules as the Budget module (DEF-001: no double counting). */
      allocationUtilizedUsd: string;
      allocationActualPaidUsd: string;
      allocationRemainingUsd: string | null;
      utilizationPercent: string | null;
      provisional: boolean;
      /** This PO's own posted (committed) and paid amounts in USD; null when FX is provisional. */
      thisPoCommittedUsd: string | null;
      thisPoPaidUsd: string | null;
    }>;
    semanticsNote: string;
  };
  truncation: {
    movementsCap: number;
    maintenanceCap: number;
    licensesCap: number;
    nonAssetStockCap: number;
  };
};

export type StoredDocumentSummary = {
  storedDocumentId: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: string;
  sha256: string;
  createdAt: string;
};

export async function searchPurchaseOrder(poNumber: string): Promise<PoSearchResult> {
  const trimmed = poNumber.trim();
  if (!trimmed) {
    throw new Error("Enter a purchase order number");
  }
  return apiGet<PoSearchResult>(`/search/purchase-orders/${encodeURIComponent(trimmed)}`);
}
