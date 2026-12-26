import { Prisma } from "@prisma/client";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { normalizeStockCode } from "../../shared/domain/inventory-units.js";
import type { AuditService } from "../../shared/audit/audit.service.js";
import type { PaginationQuery } from "../../shared/http/pagination.schema.js";
import type { NonAssetStockRepository } from "./non-asset-stock.repository.js";
import type { PrismaClient } from "@prisma/client";
import { enrichNonAssetStockItem } from "./non-asset-stock.presenter.js";
import { NonAssetStockMovementsService } from "./non-asset-stock-movements.service.js";
import { NonAssetStockMovementType } from "@prisma/client";
import { toDecimal } from "./non-asset-stock-quantities.js";
import { inventoryDetailsData, inventorySubcategory, type InventoryDetailsInput } from "../../shared/domain/inventory-details.js";

export class NonAssetStockService {
  private readonly movements: NonAssetStockMovementsService;

  constructor(
    private readonly repository: NonAssetStockRepository,
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {
    this.movements = new NonAssetStockMovementsService(prisma, audit);
  }

  get movementsService() {
    return this.movements;
  }

  async register(
    input: InventoryDetailsInput & {
      stockCode: string;
      itemName: string;
      itemType?: string;
      inventoryType?: "Software" | "Hardware" | null;
      itemIdentifier?: string | null;
      categoryId?: bigint;
      quantityOnHand: number;
      unitOfMeasure: string;
      purchaseOrderId?: bigint;
      stockReceivedDate?: string;
      currentLocation?: string;
      notes?: string;
    },
    auditContext: { actorUserId?: bigint; requestId?: string },
    includeFinancials = false,
  ) {
    const stockCode = normalizeStockCode(input.stockCode);
    if (input.purchaseOrderId) {
      const po = await this.prisma.purchaseOrder.findUnique({
        where: { purchaseOrderId: input.purchaseOrderId },
      });
      if (!po) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "Purchase order not found", 422);
      }
    }
    const received =
      input.stockReceivedDate !== undefined
        ? new Date(`${input.stockReceivedDate}T00:00:00.000Z`)
        : new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
    const qty = toDecimal(input.quantityOnHand);
    try {
      const item = await this.prisma.$transaction(async (tx) => {
        const category = input.subcategory ? await inventorySubcategory(tx, input.subcategory)
          : input.categoryId ? { categoryId: input.categoryId } : undefined;
        const created = await tx.nonAssetStockItem.create({
          data: {
            stockCode,
            itemName: input.itemName.trim(),
            ...inventoryDetailsData(input),
            itemType: input.inventoryType === undefined ? input.itemType?.trim() || null : input.inventoryType,
            itemIdentifier: input.itemIdentifier || undefined,
            category: category ? { connect: category } : undefined,
            quantityOnHand: qty,
            quantityAvailable: qty,
            unitOfMeasure: input.unitOfMeasure,
            stockReceivedDate: received,
            purchaseOrder: input.purchaseOrderId
              ? { connect: { purchaseOrderId: input.purchaseOrderId } }
              : undefined,
            currentLocation: input.currentLocation?.trim(),
            notes: input.notes?.trim(),
          },
          include: {
            category: true,
            purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, poDate: true } },
          },
        });
        await tx.nonAssetStockMovement.create({
          data: {
            stockItemId: created.stockItemId,
            movementType: NonAssetStockMovementType.INITIAL_STOCK,
            quantity: qty,
            quantityBefore: new Prisma.Decimal(0),
            quantityAfter: qty,
            performedByUserId: auditContext.actorUserId,
            referenceReason: "Initial registration",
          },
        });
        return created;
      });
      await this.audit.record({
        actorUserId: auditContext.actorUserId,
        action: "non_asset_stock.register",
        targetType: "non_asset_stock_item",
        targetId: String(item.stockItemId),
        result: "success",
        requestId: auditContext.requestId,
        metadata: { stockCode, unitOfMeasure: input.unitOfMeasure },
      });
      const totals = await this.movements.aggregateTotals(item.stockItemId);
      return enrichNonAssetStockItem(item, totals, includeFinancials);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") {
          throw new AppError(ErrorCodes.CONFLICT, "Stock code already exists", 409);
        }
        if (err.code === "P2025") {
          throw new AppError(ErrorCodes.VALIDATION_ERROR, "Invalid category", 422);
        }
      }
      throw err;
    }
  }

  async getById(stockItemId: bigint, includeFinancials = false) {
    const item = await this.repository.findById(stockItemId);
    if (!item) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Non-asset stock item not found", 404);
    }
    const totals = await this.movements.aggregateTotals(stockItemId);
    return enrichNonAssetStockItem(item, totals, includeFinancials);
  }

  async list(
    query: PaginationQuery,
    filters: { search?: string; categoryId?: bigint; unitOfMeasure?: string; outstandingForEmployeeId?: bigint },
    includeFinancials = false,
  ) {
    const outstanding = filters.outstandingForEmployeeId
      ? await this.movements.outstandingForEmployee(filters.outstandingForEmployeeId)
      : undefined;
    const result = await this.repository.list(query, {
      ...filters,
      stockItemIds: outstanding ? [...outstanding.keys()] : undefined,
    });
    return {
      items: await Promise.all(
        result.items.map(async (item) => ({
          ...enrichNonAssetStockItem(item, await this.movements.aggregateTotals(item.stockItemId), includeFinancials),
          outstandingForEmployee: outstanding?.get(item.stockItemId)?.toString(),
        })),
      ),
      total: result.total,
    };
  }

  async updateMetadata(
    stockItemId: bigint,
    data: InventoryDetailsInput & {
      itemName?: string;
      itemType?: string | null;
      inventoryType?: "Software" | "Hardware" | null;
      itemIdentifier?: string | null;
      currentLocation?: string | null;
      notes?: string | null;
    },
    auditContext: { actorUserId?: bigint; requestId?: string },
    includeFinancials = false,
  ) {
    try {
      const item = await this.prisma.$transaction(async (tx) => {
        const category = data.subcategory ? { connect: await inventorySubcategory(tx, data.subcategory) }
          : data.subcategory === null ? { disconnect: true } : undefined;
        const itemType = data.inventoryType === undefined ? data.itemType : data.inventoryType;
        const updated = await this.repository.update(stockItemId, {
          ...inventoryDetailsData(data),
          category,
          ...(data.itemName ? { itemName: data.itemName.trim() } : {}),
          itemType: itemType === undefined ? undefined : itemType?.trim() || null,
          itemIdentifier: data.itemIdentifier === undefined ? undefined : data.itemIdentifier || null,
          currentLocation: data.currentLocation === undefined ? undefined : data.currentLocation?.trim() || null,
          notes: data.notes === undefined ? undefined : data.notes?.trim() || null,
        }, tx);
        await this.audit.record({
          actorUserId: auditContext.actorUserId,
          action: "non_asset_stock.update_metadata",
          targetType: "non_asset_stock_item",
          targetId: String(stockItemId),
          result: "success",
          requestId: auditContext.requestId,
        }, tx);
        return updated;
      });
      const totals = await this.movements.aggregateTotals(stockItemId);
      return enrichNonAssetStockItem(item, totals, includeFinancials);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        throw new AppError(ErrorCodes.NOT_FOUND, "Non-asset stock item not found", 404);
      }
      throw err;
    }
  }
}
