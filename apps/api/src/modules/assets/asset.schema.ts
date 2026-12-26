import { z } from "zod";
import { inventoryDate, inventoryDetailsFields, inventoryItemType } from "../../shared/domain/inventory-details.js";

export const registerAssetSchema = z.object({
  assetCode: z.string().min(1).max(64),
  assetName: z.string().min(1).max(255),
  ...inventoryDetailsFields,
  itemType: inventoryItemType.nullish(),
  description: z.string().trim().max(4000).nullish(),
  categoryId: z.coerce.bigint().optional(),
  serialNumber: z.string().max(128).optional(),
  purchaseOrderId: z.coerce.bigint().optional(),
  purchaseOrderLineId: z.coerce.bigint().optional(),
  currentLocation: z.string().max(255).optional(),
});

export const updateAssetMetadataSchema = z
  .object({
    ...inventoryDetailsFields,
    itemType: inventoryItemType.nullish(),
    description: z.string().trim().max(4000).nullish(),
    assetName: z.string().min(1).max(255).optional(),
    serialNumber: z.string().max(128).nullish(),
    currentLocation: z.string().max(255).nullish(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "No fields to update" });

export const changeAssetStatusSchema = z.object({
  toStatus: z.enum(["IN_STOCK", "UNDER_MAINTENANCE", "DISPOSED", "WRITTEN_OFF"]),
  reason: z.string().trim().max(2000).optional(),
  effectiveDate: inventoryDate.optional(),
});
