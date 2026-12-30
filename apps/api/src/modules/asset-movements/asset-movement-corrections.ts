import { AssetMovementDocumentType, AssetTransactionType, type Asset, type AssetMovementDocument, type AssetTransaction, type Prisma } from "@prisma/client";
import { AssetStatus } from "../../shared/domain/asset-status.js";

export async function assetMovementEffects(
  tx: Prisma.TransactionClient,
  doc: AssetMovementDocument,
  lines: { asset: Asset; transaction: AssetTransaction | null }[],
) {
  const effects: { assetId: bigint; status: string; holder: bigint | null }[] = [];
  if (doc.voidedAt) return { reason: "This movement has been deleted", effects };
  const transactionCount = await tx.assetTransaction.count({ where: { movementDocumentId: doc.documentId } });
  if (!doc.employeeId || !lines.length || transactionCount !== lines.length) {
    return { reason: "The saved custody history is incomplete", effects };
  }
  const issuance = doc.documentType === AssetMovementDocumentType.ISSUANCE;
  for (const { asset, transaction } of lines) {
    const expectedType = issuance ? AssetTransactionType.ISSUE : AssetTransactionType.RETURN;
    if (!transaction || transaction.movementDocumentId !== doc.documentId || transaction.assetId !== asset.assetId ||
        transaction.employeeId !== doc.employeeId || transaction.transactionType !== expectedType) {
      return { reason: "The saved custody history is incomplete", effects };
    }
    const activeHistory: Prisma.AssetTransactionWhereInput = {
      assetId: asset.assetId,
      OR: [{ movementDocumentId: null }, { movementDocument: { voidedAt: null } }],
    };
    const later = await tx.assetTransaction.findFirst({
      where: { ...activeHistory, transactionId: { gt: transaction.transactionId } }, select: { transactionId: true },
    });
    const laterStatus = await tx.assetStatusChange.findFirst({
      where: { assetId: asset.assetId, createdAt: { gte: doc.createdAt } }, select: { statusChangeId: true },
    });
    if (later || laterStatus) return { reason: "Later movements or status changes depend on this asset", effects };
    if (asset.assetStatus !== (issuance ? AssetStatus.issued : AssetStatus.inStock) ||
        asset.currentAssigneeEmployeeId !== (issuance ? doc.employeeId : null)) {
      return { reason: "The current asset custody differs from this form", effects };
    }
    if (!issuance) {
      const prior = await tx.assetTransaction.findFirst({
        where: { ...activeHistory, transactionId: { lt: transaction.transactionId } },
        orderBy: { transactionId: "desc" },
      });
      if (prior?.transactionType !== AssetTransactionType.ISSUE || prior.employeeId !== doc.employeeId) {
        return { reason: "The preceding issuance cannot be verified", effects };
      }
    }
    effects.push({ assetId: asset.assetId, status: issuance ? AssetStatus.inStock : AssetStatus.issued, holder: issuance ? null : doc.employeeId });
  }
  return { reason: null, effects };
}
