import { apiDelete, apiGet, apiGetPage, apiPatch, apiPost } from "./client";
import { toQueryString } from "./query-string";
import type {
  CreatePurchaseOrderInput,
  PurchaseOrderLineInput,
  UpdatePurchaseOrderInput,
} from "@/lib/validators/purchase-order";

export type PurchaseOrderLine = {
  purchaseOrderLineId: string;
  lineNumber: number;
  description: string;
  lineType: string;
  quantity: string;
  unitPrice: string;
  lineSubtotal: string;
  unitOfMeasure?: string | null;
};

export type PurchaseOrder = {
  purchaseOrderId: string;
  poNumber: string;
  vendorId: string;
  contractId: string | null;
  poDate: string;
  totalAmount: string;
  currency: string;
  status: string;
  validUntil: string | null;
  documentPath: string | null;
  /** Explicit PO/LVO type; null is a historical record awaiting verified mapping. */
  orderType?: "LVO" | "PO" | null;
  usdEquivalentAmount?: string | null;
  fxRateToUsd?: string | null;
  fxRateDate?: string | null;
  fxRateSource?: string | null;
  subject?: string | null;
  quotationReference?: string | null;
  quotationDate?: string | null;
  deliveryContact?: string | null;
  deliveryLocation?: string | null;
  deliveryPeriod?: string | null;
  incoterms?: string | null;
  termsNotes?: string | null;
  expenseType?: "OPEX" | "CAPEX" | null;
  plant?: "P001" | "P002" | null;
  prNumber?: string | null;
  requisitionerId?: string | null;
  approvedBy?: string | null;
  glAccountOrCostCenter?: string | null;
  orderNetwork?: string | null;
  requisitioner?: { employeeId: string; fullName: string; employeeNumber: string } | null;
  lines?: PurchaseOrderLine[];
  vendor?: { vendorId: string; vendorName: string };
  contract?: { contractId: string; contractNumber: string; accountAssignmentCategory?: string | null } | null;
};

export type PoListParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  vendorId?: string;
  /** "LVO" | "PO" | "REVIEW" (not yet classified). */
  orderType?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
};

export type InvoiceSummary = {
  invoiceId: string;
  invoiceNumber: string;
  invoiceAmount: string;
  paymentStatus: string;
};

function cleanCreateBody(input: CreatePurchaseOrderInput) {
  const body: Record<string, unknown> = {
    orderType: input.orderType,
    poNumber: input.poNumber.trim(),
    vendorId: input.vendorId,
    poDate: input.poDate,
    currency: input.currency.toUpperCase(),
  };
  if (input.contractId) body.contractId = input.contractId;
  if (input.validUntil) body.validUntil = input.validUntil;
  for (const key of [
    "subject",
    "quotationReference",
    "quotationDate",
    "deliveryContact",
    "deliveryLocation",
    "deliveryPeriod",
    "incoterms",
    "termsNotes",
    "fxRateDate",
    "fxRateSource",
    "prNumber",
    "approvedBy",
    "glAccountOrCostCenter",
    "orderNetwork",
    "expenseType",
    "plant",
    "requisitionerId",
  ] as const) {
    const v = input[key]?.trim();
    if (v) body[key] = v;
  }
  if (input.fxRateToUsd?.trim()) body.fxRateToUsd = Number(input.fxRateToUsd.trim());
  if (input.lines && input.lines.length > 0) {
    body.lines = input.lines.map((l, i) => ({
      lineNumber: i + 1,
      description: l.description.trim(),
      lineType: l.lineType,
      ...(l.unitOfMeasure?.trim() ? { unitOfMeasure: l.unitOfMeasure.trim() } : {}),
      quantity: l.quantity,
      unitPrice: l.unitPrice,
    }));
  }
  return body;
}

export function fetchPurchaseOrders(params: PoListParams) {
  return apiGetPage<PurchaseOrder>(
    `/purchase-orders${toQueryString({
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 20,
      search: params.search,
      status: params.status,
      vendorId: params.vendorId,
      orderType: params.orderType,
      sortBy: params.sortBy,
      sortDir: params.sortDir,
    })}`,
  );
}

export function fetchPurchaseOrder(id: string) {
  return apiGet<PurchaseOrder>(`/purchase-orders/${id}`);
}

export function fetchPurchaseOrderInvoices(id: string) {
  return apiGet<InvoiceSummary[]>(`/purchase-orders/${id}/invoices`);
}

export function createPurchaseOrderDraft(input: CreatePurchaseOrderInput) {
  return apiPost<PurchaseOrder>(input.orderType === "LVO" ? "/low-value-orders" : "/purchase-orders", cleanCreateBody(input));
}

export function updatePurchaseOrderDraft(id: string, input: UpdatePurchaseOrderInput) {
  return apiPatch<PurchaseOrder>(`/purchase-orders/${id}`, input);
}

export function addPurchaseOrderLine(id: string, line: PurchaseOrderLineInput) {
  return apiPost<PurchaseOrder>(`/purchase-orders/${id}/lines`, line);
}

export function removePurchaseOrderLine(poId: string, lineId: string) {
  return apiDelete<PurchaseOrder>(`/purchase-orders/${poId}/lines/${lineId}`);
}

export function updatePurchaseOrderLine(poId: string, lineId: string, line: Omit<PurchaseOrderLineInput, "lineNumber">) {
  return apiPatch<PurchaseOrder>(`/purchase-orders/${poId}/lines/${lineId}`, line);
}

export function deletePurchaseOrder(id: string) {
  return apiDelete<{ deleted: true }>(`/purchase-orders/${id}`);
}

export function submitPurchaseOrder(id: string) {
  return apiPost<unknown>(`/purchase-orders/${id}/submit`);
}

export function approvePurchaseOrder(id: string) {
  return apiPost<unknown>(`/purchase-orders/${id}/approve`);
}

export function cancelPurchaseOrder(id: string) {
  return apiPost<unknown>(`/purchase-orders/${id}/cancel`);
}
