import { apiDelete, apiGet, apiGetPage, apiPatch, apiPost } from "./client";
import { toQueryString } from "./query-string";
import type {
  CorrectDraftInvoiceInput,
  CreateInvoiceInput,
  RecordPaymentInput,
} from "@/lib/validators/invoice";

export type Invoice = {
  invoiceId: string;
  invoiceNumber: string;
  purchaseOrderId: string | null;
  serviceOrderNumber: string | null;
  plant: string | null;
  accountAssignmentCategory: string | null;
  glAccountOrCostCenter: string | null;
  orderNetwork: string | null;
  remarks: string | null;
  onHold: boolean;
  invoiceStatus: "Paid" | "Under Process" | "Hold";
  draftRestriction: string | null;
  accounting?: { orderReference: string | null; plant: string | null; accountAssignmentCategory: string | null; glAccountOrCostCenter: string | null; orderNetwork: string | null };
  invoiceDate: string;
  invoiceAmount: string;
  currency: string;
  paymentStatus: string;
  paymentDate: string | null;
  postedAt: string | null;
  commitmentAmountUsd: string | null;
  purchaseOrder?: {
    purchaseOrderId: string;
    poNumber: string;
    vendorId: string;
    currency: string;
    orderType?: string | null;
    vendor?: { vendorId: string; vendorName: string };
    /** Phase 04 — contract is derived from the PO (read-only). */
    contract?: { contractId: string; contractNumber: string; currency: string | null; accountAssignmentCategory?: string | null } | null;
    plant?: string | null;
    glAccountOrCostCenter?: string | null;
    orderNetwork?: string | null;
  } | null;
  payments?: InvoicePayment[];
  /** Phase 04 — non-blocking post warnings (over PO total / over contract value). */
  warnings?: string[];
};

export type InvoiceBalance = {
  invoiceId: string;
  currency: string;
  reportingCurrency: string;
  invoiceAmount: string;
  totalValue: string;
  paidTotal: string | null;
  paidTotalUsd: string;
  outstanding: string | null;
  paymentStatus: string;
  postedAt: string | null;
  commitmentAmountUsd: string | null;
};

export type InvoicePayment = {
  invoicePaymentId: string;
  invoiceId: string;
  amount: string;
  currency: string;
  exchangeRateToUsd: string;
  amountUsd: string;
  paidAt: string;
  referenceNumber: string | null;
  idempotencyKey: string;
  notes: string | null;
};

export type InvoiceListParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  paymentStatus?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
};

export function fetchInvoices(params: InvoiceListParams) {
  return apiGetPage<Invoice>(
    `/invoices${toQueryString({
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 20,
      search: params.search,
      paymentStatus: params.paymentStatus,
      sortBy: params.sortBy,
      sortDir: params.sortDir,
    })}`,
  );
}

export function fetchInvoice(id: string) {
  return apiGet<Invoice>(`/invoices/${id}`);
}

export function fetchInvoiceBalance(id: string) {
  return apiGet<InvoiceBalance>(`/invoices/${id}/balance`);
}

export function fetchInvoicePayments(id: string) {
  return apiGet<InvoicePayment[]>(`/invoices/${id}/payments`);
}

export function createInvoice(input: CreateInvoiceInput) {
  return apiPost<Invoice>("/invoices", { ...input, purchaseOrderId: input.purchaseOrderId || null });
}

export function updateInvoice(id: string, input: Omit<CreateInvoiceInput, "invoiceNumber" | "invoiceDate" | "invoiceAmount">) {
  return apiPatch<Invoice>(`/invoices/${id}`, {
    ...input,
    purchaseOrderId: input.purchaseOrderId === "" ? null : input.purchaseOrderId,
  });
}

export function deleteInvoice(id: string) {
  return apiDelete<{ deleted: boolean }>(`/invoices/${id}`);
}

export function postInvoice(
  invoiceId: string,
  input: { budgetId: string; commitmentExchangeRateToUsd?: number },
) {
  return apiPost<Invoice>(`/invoices/${invoiceId}/post`, {
    budgetId: input.budgetId,
    ...(input.commitmentExchangeRateToUsd !== undefined
      ? { commitmentExchangeRateToUsd: input.commitmentExchangeRateToUsd }
      : {}),
  });
}

export function correctDraftInvoice(invoiceId: string, input: CorrectDraftInvoiceInput) {
  const body: Record<string, unknown> = {
    correctionReason: input.correctionReason.trim(),
  };
  if (input.invoiceNumber?.trim()) body.invoiceNumber = input.invoiceNumber.trim();
  if (input.invoiceDate?.trim()) body.invoiceDate = input.invoiceDate.trim();
  if (input.invoiceAmount !== undefined) body.invoiceAmount = input.invoiceAmount;
  return apiPatch<Invoice>(`/invoices/${invoiceId}/corrections`, body);
}

export function recordInvoicePayment(invoiceId: string, input: RecordPaymentInput, idempotencyKey: string) {
  const body: Record<string, unknown> = {
    amount: input.amount,
    idempotencyKey,
  };
  if (input.paidAt?.trim()) body.paidAt = new Date(input.paidAt).toISOString();
  if (input.referenceNumber?.trim()) body.referenceNumber = input.referenceNumber.trim();
  if (input.notes?.trim()) body.notes = input.notes.trim();
  if (input.exchangeRateToUsd !== undefined) body.exchangeRateToUsd = input.exchangeRateToUsd;
  return apiPost<InvoiceBalance>(`/invoices/${invoiceId}/payments`, body);
}
