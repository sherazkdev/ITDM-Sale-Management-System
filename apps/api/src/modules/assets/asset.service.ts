import { Prisma } from "@prisma/client";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import {
  AssetStatus,
  canManuallyTransition,
  canRetireFromStatus,
  normalizeAssetCode,
  transitionRequiresReason,
} from "../../shared/domain/asset-status.js";
import { inventoryDetailsData, inventorySubcategory, type InventoryDetailsInput } from "../../shared/domain/inventory-details.js";
import { stripAssetFinancials } from "../../shared/auth/finance-access.js";
import type { AuditService } from "../../shared/audit/audit.service.js";
import type { PaginationQuery } from "../../shared/http/pagination.schema.js";
import type { AssetRepository } from "./asset.repository.js";
import { withInventoryDetails } from "./asset-inventory-details.js";
import type { PrismaClient } from "@prisma/client";

export type AssetViewOptions = { includeFinancials: boolean };

function todayDateOnly(): Date {
  return new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
}

export class AssetService {
  constructor(
    private readonly repository: AssetRepository,
    private readonly audit: AuditService,
    private readonly prisma?: PrismaClient,
  ) {}

  async register(
    input: InventoryDetailsInput & {
      assetCode: string;
      assetName: string;
      categoryId?: bigint;
      serialNumber?: string;
      itemType?: "Software" | "Hardware" | null;
      description?: string | null;
      purchaseOrderId?: bigint;
      purchaseOrderLineId?: bigint;
      currentLocation?: string;
    },
    auditContext: { actorUserId?: bigint; requestId?: string },
    view: AssetViewOptions = { includeFinancials: true },
  ) {
    const assetCode = normalizeAssetCode(input.assetCode);
    try {
      const record: Prisma.AssetCreateInput = {
        assetCode,
        assetName: input.assetName.trim(),
        ...inventoryDetailsData(input),
        itemType: input.itemType,
        description: input.description || undefined,
        category: input.categoryId ? { connect: { categoryId: input.categoryId } } : undefined,
        serialNumber: input.serialNumber,
        purchaseOrder: input.purchaseOrderId
          ? { connect: { purchaseOrderId: input.purchaseOrderId } }
          : undefined,
        purchaseOrderLine: input.purchaseOrderLineId
          ? { connect: { purchaseOrderLineId: input.purchaseOrderLineId } }
          : undefined,
        currentLocation: input.currentLocation,
        assetStatus: AssetStatus.inStock,
      };
      const name = input.subcategory;
      const asset = name && this.prisma
        ? await this.prisma.$transaction(async (tx) => this.repository.create({
          ...record,
          category: { connect: await inventorySubcategory(tx, name) },
        }, tx))
        : await this.repository.create(record);
      await this.audit.record({
        actorUserId: auditContext.actorUserId,
        action: "asset.register",
        targetType: "asset",
        targetId: String(asset.assetId),
        result: "success",
        requestId: auditContext.requestId,
        metadata: { assetCode },
      });
      return view.includeFinancials ? asset : stripAssetFinancials(asset);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") {
          throw new AppError(ErrorCodes.CONFLICT, "Asset code already exists", 409);
        }
        if (err.code === "P2025") {
          throw new AppError(ErrorCodes.VALIDATION_ERROR, "Invalid category or purchase reference", 422);
        }
      }
      throw err;
    }
  }

  /**
   * Phase 02 — Update Status / Dispose Off / Write-Off.
   * Row-locked so a concurrent issue/return cannot interleave; history + audit are written in
   * the same transaction. Issued assets must be returned first; terminal states never change.
   */
  async changeStatus(
    assetId: bigint,
    input: { toStatus: string; reason?: string; effectiveDate?: string },
    auditContext: { actorUserId?: bigint; requestId?: string },
    view: AssetViewOptions = { includeFinancials: true },
  ) {
    if (!this.prisma) {
      throw new AppError(ErrorCodes.INTERNAL_ERROR, "Asset status service not configured", 500);
    }
    const reason = input.reason?.trim() || undefined;
    if (transitionRequiresReason(input.toStatus) && !reason) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR,
        "A reason is required to dispose off or write off an asset",
        422,
      );
    }
    const effectiveDate = input.effectiveDate
      ? new Date(`${input.effectiveDate}T00:00:00.000Z`)
      : todayDateOnly();

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT asset_id FROM assets WHERE asset_id = ${assetId} FOR UPDATE`;
      const existing = await tx.asset.findUnique({ where: { assetId } });
      if (!existing) {
        throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found", 404);
      }
      if (existing.assetStatus === AssetStatus.issued) {
        throw new AppError(
          ErrorCodes.CONFLICT,
          "Asset is issued — record the return before changing its status",
          409,
        );
      }
      if (!canManuallyTransition(existing.assetStatus, input.toStatus)) {
        throw new AppError(
          ErrorCodes.CONFLICT,
          `Status change ${existing.assetStatus} → ${input.toStatus} is not allowed`,
          409,
        );
      }
      const asset = await tx.asset.update({
        where: { assetId },
        data: { assetStatus: input.toStatus, currentAssigneeEmployeeId: null },
        include: { category: true },
      });
      await tx.assetStatusChange.create({
        data: {
          assetId,
          fromStatus: existing.assetStatus,
          toStatus: input.toStatus,
          reason,
          effectiveDate,
          changedByUserId: auditContext.actorUserId,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: auditContext.actorUserId,
          action: "asset.status_change",
          targetType: "asset",
          targetId: String(assetId),
          result: "success",
          requestId: auditContext.requestId,
          metadata: {
            assetCode: existing.assetCode,
            fromStatus: existing.assetStatus,
            toStatus: input.toStatus,
            effectiveDate: effectiveDate.toISOString().slice(0, 10),
          },
        },
      });
      return asset;
    });
    return view.includeFinancials ? updated : stripAssetFinancials(updated);
  }

  listStatusChanges(assetId: bigint) {
    if (!this.prisma) return Promise.resolve([]);
    return this.prisma.assetStatusChange.findMany({
      where: { assetId },
      orderBy: { createdAt: "asc" },
      include: { changedByUser: { select: { userId: true, username: true, displayName: true } } },
    });
  }

  async getById(assetId: bigint, view: AssetViewOptions) {
    const asset = await this.repository.findById(assetId);
    if (!asset) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found", 404);
    }
    const result = withInventoryDetails(asset);
    return view.includeFinancials ? result : stripAssetFinancials(result);
  }

  async updateMetadata(
    assetId: bigint,
    data: InventoryDetailsInput & {
      assetName?: string;
      serialNumber?: string | null;
      currentLocation?: string | null;
      itemType?: "Software" | "Hardware" | null;
      description?: string | null;
    },
    auditContext: { actorUserId?: bigint; requestId?: string },
    view: AssetViewOptions = { includeFinancials: true },
  ) {
    try {
      const fields: Prisma.AssetUpdateInput = {
        ...inventoryDetailsData(data),
        ...(data.assetName ? { assetName: data.assetName.trim() } : {}),
        ...(data.serialNumber !== undefined ? { serialNumber: data.serialNumber } : {}),
        ...(data.currentLocation !== undefined ? { currentLocation: data.currentLocation } : {}),
        itemType: data.itemType,
        description: data.description === undefined ? undefined : data.description || null,
        category: data.subcategory === null ? { disconnect: true } : undefined,
      };
      const name = data.subcategory;
      const asset = name && this.prisma
        ? await this.prisma.$transaction(async (tx) => this.repository.updateMetadata(assetId, {
          ...fields,
          category: { connect: await inventorySubcategory(tx, name) },
        }, tx))
        : await this.repository.updateMetadata(assetId, fields);
      await this.audit.record({
        actorUserId: auditContext.actorUserId,
        action: "asset.update_metadata",
        targetType: "asset",
        targetId: String(assetId),
        result: "success",
        requestId: auditContext.requestId,
      });
      return view.includeFinancials ? asset : stripAssetFinancials(asset);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found", 404);
      }
      throw err;
    }
  }

  async retire(
    assetId: bigint,
    auditContext: { actorUserId?: bigint; requestId?: string },
    view: AssetViewOptions = { includeFinancials: true },
  ) {
    const existing = await this.repository.findById(assetId);
    if (!existing) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found", 404);
    }
    if (!canRetireFromStatus(existing.assetStatus)) {
      throw new AppError(
        ErrorCodes.CONFLICT,
        "Only in-stock assets can be retired (issuance/return via movement APIs)",
        409,
      );
    }
    const asset = await this.repository.retire(assetId);
    if (!asset) {
      throw new AppError(
        ErrorCodes.CONFLICT,
        "Only in-stock assets can be retired (issuance/return via movement APIs)",
        409,
      );
    }
    await this.audit.record({
      actorUserId: auditContext.actorUserId,
      action: "asset.retire",
      targetType: "asset",
      targetId: String(assetId),
      result: "success",
      requestId: auditContext.requestId,
    });
    return view.includeFinancials ? asset : stripAssetFinancials(asset);
  }

  async list(
    query: PaginationQuery,
    filters: { search?: string; categoryId?: bigint; status?: string; assigneeEmployeeId?: bigint },
    view: AssetViewOptions,
  ) {
    const result = await this.repository.list(query, filters);
    const items = result.items.map(withInventoryDetails);
    return {
      ...result,
      items: view.includeFinancials ? items : items.map(stripAssetFinancials),
    };
  }

  getHistory(assetId: bigint) {
    return this.repository.listHistory(assetId);
  }
}
