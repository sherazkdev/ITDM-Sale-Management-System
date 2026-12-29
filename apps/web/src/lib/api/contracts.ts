import { apiGet, apiGetPage, apiPatch, apiPost } from "./client";
import { toQueryString } from "./query-string";
import type { CreateContractInput, UpdateContractInput } from "@/lib/validators/contract";

export type Contract = {
  contractId: string;
  contractNumber: string;
  vendorId: string;
  startDate: string;
  expiryDate: string;
  contractValue: string | null;
  currency?: string | null;
  renewalStatus: string | null;
  documentPath: string | null;
  vendor?: { vendorId: string; vendorName: string };
  durationDays: number;
  remainingDays: number;
  expired: boolean;
  plant?: "P001" | "P002" | null;
  budgetHead?: string | null;
  accountAssignmentCategory?: string | null;
  departmentId?: string | null;
  department?: { departmentId: string; departmentName: string } | null;
  endUserId?: string | null;
  endUser?: { employeeId: string; employeeNumber: string; fullName: string } | null;
};

export type ContractListParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  vendorId?: string;
  expiringBefore?: string;
};

export type PurchaseOrderSummary = {
  purchaseOrderId: string;
  poNumber: string;
  status: string;
  totalAmount: string;
  currency: string;
  poDate: string;
};

export function fetchContracts(params: ContractListParams) {
  return apiGetPage<Contract>(
    `/contracts${toQueryString({
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 20,
      search: params.search,
      vendorId: params.vendorId,
      before: params.expiringBefore,
    })}`,
  );
}

export function fetchContract(id: string) {
  return apiGet<Contract>(`/contracts/${id}`);
}

export function fetchContractPurchaseOrders(id: string) {
  return apiGet<PurchaseOrderSummary[]>(`/contracts/${id}/purchase-orders`);
}

export function createContract(input: CreateContractInput) {
  const body: Record<string, unknown> = {
    contractNumber: input.contractNumber.trim(),
    vendorId: input.vendorId,
    startDate: input.startDate,
    expiryDate: input.expiryDate,
  };
  if (input.contractValue !== undefined) body.contractValue = input.contractValue;
  if (input.renewalStatus) body.renewalStatus = input.renewalStatus;
  if (input.currency) body.currency = input.currency.toUpperCase();
  for (const field of ["plant", "budgetHead", "accountAssignmentCategory", "departmentId", "endUserId"] as const) {
    if (input[field]) body[field] = input[field];
  }
  return apiPost<Contract>("/contracts", body);
}

export function updateContract(id: string, input: UpdateContractInput) {
  const body: Record<string, unknown> = { ...input };
  if (input.vendorId) body.vendorId = input.vendorId;
  if (input.currency) body.currency = input.currency.toUpperCase();
  else delete body.currency;
  for (const field of ["plant", "departmentId", "endUserId"] as const) {
    if (body[field] === "") body[field] = null;
  }
  return apiPatch<Contract>(`/contracts/${id}`, body);
}

export type ContractFinancialSummary = {
  contractId: string;
  contractNumber: string;
  contractCurrency: string | null;
  contractTotal: string | null;
  postedInvoiced: string | null;
  paid: string | null;
  outstanding: string | null;
  draftInvoiced: string | null;
  remainingUninvoiced: string | null;
  remainingValue: string | null;
  mixedCurrency: boolean;
  overInvoiced: boolean;
  byCurrency: Array<{
    currency: string;
    postedInvoiced: string;
    draftInvoiced: string;
    paid: string;
    outstanding: string;
    postedInvoiceCount: number;
    draftInvoiceCount: number;
  }>;
  otherCurrencies: string[];
  notes: string[];
  invoices: Array<{
    invoiceId: string;
    invoiceNumber: string;
    purchaseOrderId: string;
    poNumber: string;
    currency: string;
    invoiceAmount: string;
    posted: boolean;
    paymentStatus: string;
  }>;
};

/** Phase 04 — posted invoices consume the contract; payments only change paid / outstanding. */
export function fetchContractFinancialSummary(id: string) {
  return apiGet<ContractFinancialSummary>(`/contracts/${id}/financial-summary`);
}
