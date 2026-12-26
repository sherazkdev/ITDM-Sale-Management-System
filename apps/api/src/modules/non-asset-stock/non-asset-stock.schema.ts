import { z } from "zod";
import { UNITS_OF_MEASURE } from "../../shared/domain/inventory-units.js";
import { inventoryDate, inventoryDetailsFields, inventoryItemType } from "../../shared/domain/inventory-details.js";

export const createNonAssetStockItemSchema = z.object({
  stockCode: z.string().min(1).max(64),
  itemName: z.string().min(1).max(255),
  ...inventoryDetailsFields,
  inventoryType: inventoryItemType.nullish(),
  itemIdentifier: z.string().trim().max(128).nullish(),
  itemType: z.string().max(64).optional(),
  /** Legacy optional — Category removed from Add Stock UX (Phase 02). */
  categoryId: z.string().regex(/^\d+$/).optional(),
  quantityOnHand: z.coerce.number().positive("Quantity must be greater than zero"),
  unitOfMeasure: z.enum(UNITS_OF_MEASURE as unknown as [string, ...string[]]),
  purchaseOrderId: z.string().regex(/^\d+$/).optional(),
  stockReceivedDate: inventoryDate.optional(),
  currentLocation: z.string().max(255).optional(),
  notes: z.string().max(4000).optional(),
});

export const updateNonAssetStockItemSchema = z.object({
  ...inventoryDetailsFields,
  inventoryType: inventoryItemType.nullish(),
  itemIdentifier: z.string().trim().max(128).nullish(),
  itemName: z.string().min(1).max(255).optional(),
  itemType: z.string().max(64).optional().nullable(),
  currentLocation: z.string().max(255).nullish(),
  notes: z.string().max(4000).nullish(),
});

const positiveQty = z.coerce.number().positive("Quantity must be greater than zero");

export const nonAssetStockMovementBodySchema = z.object({
  quantity: positiveQty,
  employeeId: z.string().regex(/^\d+$/).optional(),
  department: z.string().min(1).max(128).optional(),
  referenceReason: z.string().max(255).optional(),
  location: z.string().trim().max(255).optional(),
  conditionNotes: z.string().trim().max(4000).optional(),
  idempotencyKey: z.string().min(1).max(128).optional(),
});

export const nonAssetStockQuantityBodySchema = z.object({
  quantity: positiveQty,
  referenceReason: z.string().max(255).optional(),
  idempotencyKey: z.string().min(1).max(128).optional(),
});

export const listNonAssetStockMovementsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  employeeId: z.string().regex(/^\d+$/).optional(),
});

export const listNonAssetStockQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(128).optional(),
  outstandingForEmployeeId: z.string().regex(/^[1-9]\d*$/).optional(),
  categoryId: z.string().regex(/^\d+$/).optional(),
  unitOfMeasure: z.string().max(32).optional(),
  sortBy: z.string().max(64).optional(),
  sortDir: z.enum(["asc", "desc"]).optional().default("asc"),
});
