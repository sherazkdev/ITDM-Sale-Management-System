import type { Prisma } from "@prisma/client";

export const assetInventoryRelations = {
  purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, orderType: true } },
  purchaseOrderLine: {
    select: {
      description: true,
      purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, orderType: true } },
    },
  },
} satisfies Prisma.AssetInclude;

type AssetWithInventoryRelations = Prisma.AssetGetPayload<{ include: typeof assetInventoryRelations }>;

export function withInventoryDetails<T extends AssetWithInventoryRelations>(asset: T) {
  const { purchaseOrder, purchaseOrderLine, ...record } = asset;
  const lineOrder = purchaseOrderLine?.purchaseOrder;
  const purchaseOrderConflict = Boolean(
    purchaseOrder && lineOrder && purchaseOrder.purchaseOrderId !== lineOrder.purchaseOrderId,
  );
  const linkedOrder = purchaseOrderConflict ? null : purchaseOrder ?? lineOrder;
  return {
    ...record,
    itemDescription: asset.description ?? purchaseOrderLine?.description ?? null,
    linkedPurchaseOrderId: linkedOrder?.purchaseOrderId ?? null,
    linkedPoNumber: linkedOrder?.poNumber ?? null,
    linkedPurchaseOrderType: linkedOrder?.orderType ?? null,
    purchaseOrderConflict,
  };
}
