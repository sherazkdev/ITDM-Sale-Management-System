import { apiGet, apiGetPage, apiPatch, apiPost } from "./client";
import { toQueryString } from "./query-string";
import type { RegisterAssetInput, UpdateAssetMetadataInput } from "@/lib/validators/asset";
import { inventoryEditBody } from "./inventory-details";

export type Asset = {
  assetId: string;
  assetCode: string;
  assetName: string;
  assetStatus: string;
  /** Legacy — null for stock entered after the client removed Category from Add Stock. */
  categoryId: string | null;
  serialNumber: string | null;
  itemType?: string | null;
  make?: string | null;
  model?: string | null;
  description?: string | null;
  purchaseOrderId: string | null;
  purchaseDate: string | null;
  purchaseCost?: string | null;
  currentLocation: string | null;
  currentAssigneeEmployeeId: string | null;
  itemDescription?: string | null;
  linkedPoNumber?: string | null;
  linkedPurchaseOrderType?: string | null;
  linkedPurchaseOrderId?: string | null;
  purchaseOrderConflict?: boolean;
  category?: { categoryId: string; categoryName: string };
};

export type AssetHistoryRow = {
  transactionId: string;
  transactionType: string;
  transactionDate: string;
  receivingDepartment?: string | null;
  employee?: { employeeId: string; fullName: string; employeeNumber: string } | null;
  movementDocument?: { documentId: string; documentNumber: string; voidedAt?: string | null } | null;
};

export type AssetHolder = {
  employeeId: string;
  fullName: string;
  employeeNumber: string;
} | null;

export type AssetListParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  categoryId?: string;
  assigneeEmployeeId?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
};

function cleanRegisterBody(input: RegisterAssetInput) {
  const body: Record<string, unknown> = {
    assetCode: input.assetCode.trim(),
    assetName: input.assetName.trim(),
  };
  if (input.categoryId) body.categoryId = input.categoryId;
  if (input.serialNumber) body.serialNumber = input.serialNumber;
  if (input.subcategory) body.subcategory = input.subcategory;
  if (input.itemType) body.itemType = input.itemType;
  if (input.make) body.make = input.make;
  if (input.model) body.model = input.model;
  if (input.description?.trim()) body.description = input.description.trim();
  if (input.purchaseOrderId) body.purchaseOrderId = input.purchaseOrderId;
  if (input.purchaseOrderLineId) body.purchaseOrderLineId = input.purchaseOrderLineId;
  if (input.purchaseDate) body.purchaseDate = input.purchaseDate;
  if (input.purchaseCost !== undefined && input.purchaseCost !== "") body.purchaseCost = input.purchaseCost;
  if (input.currentLocation) body.currentLocation = input.currentLocation;
  return body;
}

export function fetchAssets(params: AssetListParams) {
  return apiGetPage<Asset>(
    `/assets${toQueryString({
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 20,
      search: params.search,
      status: params.status,
      categoryId: params.categoryId,
      assigneeEmployeeId: params.assigneeEmployeeId,
      sortBy: params.sortBy,
      sortDir: params.sortDir,
    })}`,
  );
}

export function fetchAsset(id: string) {
  return apiGet<Asset>(`/assets/${id}`);
}

export function fetchAssetHistory(id: string) {
  return apiGet<AssetHistoryRow[]>(`/assets/${id}/history`);
}

export function fetchAssetCurrentHolder(id: string) {
  return apiGet<AssetHolder>(`/assets/${id}/current-holder`);
}

export function registerAsset(input: RegisterAssetInput) {
  return apiPost<Asset>("/assets", cleanRegisterBody(input));
}

export function updateAssetMetadata(id: string, input: UpdateAssetMetadataInput) {
  return apiPatch<Asset>(`/assets/${id}`, inventoryEditBody(input));
}

export type ManualAssetStatus = "IN_STOCK" | "UNDER_MAINTENANCE" | "DISPOSED" | "WRITTEN_OFF";

export type AssetStatusChangeRow = {
  statusChangeId: string;
  fromStatus: string;
  toStatus: string;
  reason: string | null;
  effectiveDate: string;
  createdAt: string;
  changedByUser?: { userId: string; username: string; displayName: string | null } | null;
};

/** Phase 02 — Update Status / Dispose Off / Write-Off (reason required for the last two). */
export function changeAssetStatus(
  id: string,
  input: { toStatus: ManualAssetStatus; reason?: string; effectiveDate?: string },
) {
  const body: Record<string, unknown> = { toStatus: input.toStatus };
  if (input.reason?.trim()) body.reason = input.reason.trim();
  if (input.effectiveDate) body.effectiveDate = input.effectiveDate;
  return apiPost<Asset>(`/assets/${id}/status`, body);
}

export function fetchAssetStatusHistory(id: string) {
  return apiGet<AssetStatusChangeRow[]>(`/assets/${id}/status-history`);
}

export function retireAsset(id: string) {
  return apiPost<Asset>(`/assets/${id}/retire`);
}
