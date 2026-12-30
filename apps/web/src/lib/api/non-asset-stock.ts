import { apiDelete, apiGet, apiGetPage, apiPatch, apiPost } from "./client";
import { toQueryString } from "./query-string";
import type { RegisterNonAssetStockInput, UpdateNonAssetStockMetadataInput } from "@/lib/validators/non-asset-stock";
import { inventoryEditBody } from "./inventory-details";

export type NonAssetStockItem = {
  stockItemId: string;
  stockCode: string;
  itemName: string;
  itemType: string | null;
  make?: string | null;
  model?: string | null;
  itemIdentifier?: string | null;
  purchaseDate?: string | null;
  purchaseCost?: string | null;
  /** Legacy — null when entered without Category (Phase 02). */
  categoryId: string | null;
  quantityOnHand: number | string;
  quantityAvailable: number | string;
  quantityTotalReceived?: number;
  quantityIssued?: number;
  quantityReturned?: number;
  quantityReplenished?: number;
  quantityWrittenOff?: number;
  quantityIssuedOutstanding?: number;
  outstandingForEmployee?: string;
  quantityAvailableNote?: string | null;
  unitOfMeasure: string;
  stockReceivedDate: string;
  purchaseOrderId: string | null;
  currentLocation: string | null;
  notes: string | null;
  category?: { categoryId: string; categoryName: string };
  purchaseOrder?: { purchaseOrderId: string; poNumber: string; poDate: string; orderType?: string | null } | null;
};

export async function fetchNonAssetStockItems(params?: {
  page?: number;
  pageSize?: number;
  search?: string;
  outstandingForEmployeeId?: string;
  categoryId?: string;
  unitOfMeasure?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
}) {
  return apiGetPage<NonAssetStockItem>(
    `/non-asset-stock-items${toQueryString({
      page: params?.page ?? 1,
      pageSize: params?.pageSize ?? 20,
      search: params?.search,
      outstandingForEmployeeId: params?.outstandingForEmployeeId,
      categoryId: params?.categoryId,
      unitOfMeasure: params?.unitOfMeasure,
      sortBy: params?.sortBy,
      sortDir: params?.sortDir,
    })}`,
  );
}

export async function fetchNonAssetStockItem(id: string) {
  return apiGet<NonAssetStockItem>(`/non-asset-stock-items/${id}`);
}

export async function registerNonAssetStockItem(input: {
  stockCode: string;
  itemName: string;
  itemType?: string;
  categoryId?: string;
  quantityOnHand: number;
  unitOfMeasure: string;
  purchaseOrderId?: string;
  stockReceivedDate?: string;
  currentLocation?: string;
  notes?: string;
} & Pick<RegisterNonAssetStockInput, "inventoryType" | "subcategory" | "make" | "model" | "itemIdentifier" | "purchaseDate" | "purchaseCost">) {
  const body: Record<string, unknown> = {
    stockCode: input.stockCode.trim(),
    itemName: input.itemName.trim(),
    quantityOnHand: input.quantityOnHand,
    unitOfMeasure: input.unitOfMeasure,
  };
  if (input.categoryId?.trim()) body.categoryId = input.categoryId.trim();
  if (input.itemType?.trim()) body.itemType = input.itemType.trim();
  if (input.inventoryType) body.inventoryType = input.inventoryType;
  if (input.subcategory) body.subcategory = input.subcategory;
  if (input.make) body.make = input.make;
  if (input.model) body.model = input.model;
  if (input.itemIdentifier?.trim()) body.itemIdentifier = input.itemIdentifier.trim();
  if (input.purchaseDate) body.purchaseDate = input.purchaseDate;
  if (input.purchaseCost !== undefined && input.purchaseCost !== "") body.purchaseCost = input.purchaseCost;
  if (input.purchaseOrderId?.trim()) body.purchaseOrderId = input.purchaseOrderId.trim();
  if (input.stockReceivedDate?.trim()) body.stockReceivedDate = input.stockReceivedDate.trim();
  if (input.currentLocation?.trim()) body.currentLocation = input.currentLocation.trim();
  if (input.notes?.trim()) body.notes = input.notes.trim();
  return apiPost<NonAssetStockItem>("/non-asset-stock-items", body);
}

export async function updateNonAssetStockItem(
  id: string,
  input: UpdateNonAssetStockMetadataInput & { itemType?: string | null },
) {
  return apiPatch<NonAssetStockItem>(`/non-asset-stock-items/${id}`, inventoryEditBody(input));
}

export type NonAssetStockMovement = {
  movementId: string;
  stockItemId: string;
  movementType: string;
  voidedAt?: string | null;
  editableQuantity?: string;
  quantity: number;
  quantityBefore: number | null;
  quantityAfter: number | null;
  employeeId: string | null;
  department: string | null;
  referenceReason: string | null;
  location?: string | null;
  conditionNotes?: string | null;
  idempotencyKey: string | null;
  createdAt: string;
  employee?: {
    employeeId: string;
    employeeNumber: string;
    fullName: string;
    department: string | null;
    designation?: string | null;
  } | null;
  performedByUser?: { userId: string; displayName: string } | null;
};

type MovementPayload = {
  quantity: number;
  employeeId?: string;
  department?: string;
  referenceReason?: string;
  location?: string;
  conditionNotes?: string;
  idempotencyKey?: string;
};

export async function fetchNonAssetStockMovements(stockItemId: string, page = 1, pageSize = 50) {
  return apiGetPage<NonAssetStockMovement>(
    `/non-asset-stock-items/${stockItemId}/movements${toQueryString({ page, pageSize })}`,
  );
}

export function fetchNonAssetStockMovement(stockItemId: string, movementId: string) {
  return apiGet<{ movement: NonAssetStockMovement; item: NonAssetStockItem; correctionRestriction: string | null }>(
    `/non-asset-stock-items/${stockItemId}/movements/${movementId}`,
  );
}

type StockFormSummary = Pick<NonAssetStockMovement, "movementId" | "stockItemId" | "movementType" | "createdAt" | "referenceReason" | "employee"> & {
  stockItem: { stockCode: string; itemName: string };
};

export function fetchStockForms(search: string, page: number, pageSize: number) {
  return apiGetPage<StockFormSummary>(`/non-asset-stock-items/forms${toQueryString({ search, page, pageSize })}`);
}

export function updateStockForm(stockItemId: string, id: string, input: {
  location?: string | null; referenceReason?: string | null; conditionNotes?: string | null;
  department?: string | null; quantity?: string;
}) {
  return apiPatch<unknown>(`/non-asset-stock-items/${stockItemId}/movements/${id}`, input);
}

export function deleteStockForm(stockItemId: string, id: string) {
  return apiDelete<unknown>(`/non-asset-stock-items/${stockItemId}/movements/${id}`);
}

async function postMovement(stockItemId: string, path: string, body: MovementPayload) {
  return apiPost<{ movement: NonAssetStockMovement; item: NonAssetStockItem }>(
    `/non-asset-stock-items/${stockItemId}/movements/${path}`,
    body,
  );
}

export const issueNonAssetStock = (id: string, body: MovementPayload) => postMovement(id, "issue", body);
export const returnNonAssetStock = (id: string, body: MovementPayload) => postMovement(id, "return", body);
export const replenishNonAssetStock = (id: string, body: Omit<MovementPayload, "employeeId" | "department">) =>
  postMovement(id, "replenish", body);
export const writeOffNonAssetStock = (id: string, body: Omit<MovementPayload, "employeeId" | "department">) =>
  postMovement(id, "write-off", body);
