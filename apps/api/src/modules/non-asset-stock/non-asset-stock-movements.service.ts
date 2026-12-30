import { NonAssetStockMovementType, Prisma, type NonAssetStockMovement, type PrismaClient } from "@prisma/client";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import type { AuditService } from "../../shared/audit/audit.service.js";
import type { PaginationQuery } from "../../shared/http/pagination.schema.js";
import {
  assertNonNegativeAvailable,
  assertPositiveQuantity,
  toDecimal,
} from "./non-asset-stock-quantities.js";
import { enrichNonAssetStockMovement, enrichNonAssetStockItem } from "./non-asset-stock.presenter.js";
import { stripAssetFinancials } from "../../shared/auth/finance-access.js";

import type { UpdateStockForm } from "./non-asset-stock.schema.js";

const handovers = { in: [NonAssetStockMovementType.ISSUE, NonAssetStockMovementType.RETURN] };

type AuditCtx = { actorUserId?: bigint; requestId?: string };
type StockHandoverInput = {
  quantity: number;
  employeeId?: bigint;
  department?: string;
  referenceReason?: string;
  location?: string;
  conditionNotes?: string;
  idempotencyKey?: string;
};

const movementPeople = {
  employee: {
    select: { employeeId: true, employeeNumber: true, fullName: true, department: true, designation: true },
  },
  performedByUser: { select: { userId: true, displayName: true } },
} satisfies Prisma.NonAssetStockMovementInclude;

class IdempotencyConflictError extends Error {
  constructor(readonly idempotencyKey: string) {
    super("IDEMPOTENCY_CONFLICT");
    this.name = "IdempotencyConflictError";
  }
}

export type MovementTotals = {
  quantityIssued: number;
  quantityReturned: number;
  quantityReplenished: number;
  quantityWrittenOff: number;
  quantityIssuedOutstanding: number;
};

export class NonAssetStockMovementsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  async aggregateTotals(
    stockItemId: bigint,
    client: PrismaClient | Prisma.TransactionClient = this.prisma,
  ): Promise<MovementTotals> {
    const grouped = await client.nonAssetStockMovement.groupBy({
      by: ["movementType"],
      where: { stockItemId, voidedAt: null },
      _sum: { quantity: true },
    });
    const sum = (type: NonAssetStockMovementType) =>
      grouped.find((group) => group.movementType === type)?._sum.quantity ?? new Prisma.Decimal(0);
    const issued = sum(NonAssetStockMovementType.ISSUE);
    const returned = sum(NonAssetStockMovementType.RETURN);
    return {
      quantityIssued: issued.toNumber(),
      quantityReturned: returned.toNumber(),
      quantityReplenished: sum(NonAssetStockMovementType.REPLENISHMENT).toNumber(),
      quantityWrittenOff: sum(NonAssetStockMovementType.WRITE_OFF).toNumber(),
      quantityIssuedOutstanding: Prisma.Decimal.max(0, issued.sub(returned)).toNumber(),
    };
  }

  async listForStockItem(stockItemId: bigint, query: PaginationQuery, employeeId?: bigint) {
    const where: Prisma.NonAssetStockMovementWhereInput = {
      stockItemId,
      ...(employeeId ? { employeeId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.nonAssetStockMovement.findMany({
        where,
        include: movementPeople,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.nonAssetStockMovement.count({ where }),
    ]);
    return {
      items: rows.map(enrichNonAssetStockMovement),
      total,
    };
  }

  async getMovement(stockItemId: bigint, movementId: bigint) {
    const record = await this.prisma.nonAssetStockMovement.findFirst({
      where: {
        stockItemId,
        movementId,
        voidedAt: null,
        movementType: { in: [NonAssetStockMovementType.ISSUE, NonAssetStockMovementType.RETURN] },
      },
      include: {
        ...movementPeople,
        stockItem: {
          include: {
            category: true,
            purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, poDate: true } },
          },
        },
      },
    });
    if (!record) throw new AppError(ErrorCodes.NOT_FOUND, "Stock movement not found", 404);
    const { stockItem, ...movement } = record;
    return {
      movement: { ...enrichNonAssetStockMovement(movement), editableQuantity: String(movement.quantity) },
      correctionRestriction: await this.correctionRestriction(this.prisma, movement, stockItem.quantityAvailable),
      item: enrichNonAssetStockItem(stockItem, await this.aggregateTotals(stockItemId)),
    };
  }

  async listForms(query: PaginationQuery, search: string) {
    const matches = { contains: search, mode: "insensitive" } as const;
    const id = /^[1-9]\d{0,17}$/.test(search) ? BigInt(search) : undefined;
    const where: Prisma.NonAssetStockMovementWhereInput = {
      voidedAt: null, movementType: handovers,
      ...(search && { OR: [
        ...(id ? [{ movementId: id }] : []),
        { referenceReason: matches },
        { employee: { fullName: matches } }, { employee: { employeeNumber: matches } },
        { stockItem: { OR: [{ stockCode: matches }, { itemName: matches }] } },
      ] }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.nonAssetStockMovement.findMany({
        where, orderBy: { movementId: "desc" }, skip: (query.page - 1) * query.pageSize, take: query.pageSize,
        select: { movementId: true, movementType: true, stockItemId: true, createdAt: true, referenceReason: true,
          stockItem: { select: { stockCode: true, itemName: true } },
          employee: { select: { employeeNumber: true, fullName: true } },
        },
      }),
      this.prisma.nonAssetStockMovement.count({ where }),
    ]);
    return { items, total };
  }

  private async correctionRestriction(tx: Prisma.TransactionClient, movement: NonAssetStockMovement, available: Prisma.Decimal) {
    const { stockItemId, movementId, quantityBefore, quantityAfter, quantity, movementType } = movement;
    const latest = await tx.nonAssetStockMovement.findFirst({
      where: { stockItemId, voidedAt: null }, orderBy: { movementId: "desc" }, select: { movementId: true },
    });
    if (latest?.movementId !== movementId) return "Later stock movements depend on this entry";
    const expectedAfter = movementType === NonAssetStockMovementType.ISSUE
      ? quantityBefore?.sub(quantity) : quantityBefore?.add(quantity);
    if (!quantityBefore || !quantityAfter || quantityBefore.lt(0) || !expectedAfter?.eq(quantityAfter) ||
        !quantityAfter.eq(available) || (!movement.employeeId && !movement.department)) {
      return "The saved stock balance or recipient cannot be verified";
    }
    return null;
  }

  private async correctForm(stockItemId: bigint, movementId: bigint, input: UpdateStockForm | null, ctx: AuditCtx) {
    return this.prisma.$transaction(async (tx) => {
      // Issue, return and correction use the same stock item lock.
      const item = await this.lockStockItem(tx, stockItemId);
      const movement = await tx.nonAssetStockMovement.findFirst({
        where: { stockItemId, movementId, voidedAt: null, movementType: handovers },
      });
      if (!movement) throw new AppError(ErrorCodes.NOT_FOUND, "Stock movement not found", 404);
      if (input?.department !== undefined && !movement.employeeId) {
        throw new AppError(ErrorCodes.CONFLICT, "Department identifies the recipient of this movement", 409);
      }
      const quantity = input?.quantity === undefined ? movement.quantity : toDecimal(input.quantity);
      const changesStock = input === null || !quantity.eq(movement.quantity);
      let available = item.quantityAvailable;
      if (changesStock) {
        const restriction = await this.correctionRestriction(tx, movement, available);
        if (restriction) throw new AppError(ErrorCodes.CONFLICT, restriction, 409);
        const before = movement.quantityBefore!;
        const issuance = movement.movementType === NonAssetStockMovementType.ISSUE;
        const corrected = input === null ? new Prisma.Decimal(0) : quantity;
        available = issuance ? before.sub(corrected) : before.add(corrected);
        assertNonNegativeAvailable(available);
        const outstanding = await this.outstandingIssuedToRecipient(
          tx, stockItemId, movement.employeeId ?? undefined, movement.department ?? undefined,
        );
        const correctedOutstanding = issuance
          ? outstanding.sub(movement.quantity).add(corrected)
          : outstanding.add(movement.quantity).sub(corrected);
        if (correctedOutstanding.lt(0)) {
          throw new AppError(ErrorCodes.VALIDATION_ERROR, "Correction exceeds outstanding issued stock for this recipient", 422);
        }
        if (available.gt(item.quantityOnHand)) {
          throw new AppError(ErrorCodes.CONFLICT, "Correction would exceed the registered stock balance", 409);
        }
        await tx.nonAssetStockItem.update({ where: { stockItemId }, data: { quantityAvailable: available } });
      }
      const details = input && {
        department: input.department, referenceReason: input.referenceReason,
        location: input.location, conditionNotes: input.conditionNotes,
      };
      const before: Record<string, string | null> = {};
      const after: Record<string, string | null> = {};
      if (details) {
        for (const key of Object.keys(details) as (keyof typeof details)[]) {
          if (details[key] !== undefined) {
            before[key] = movement[key];
            after[key] = details[key] ?? null;
          }
        }
      }
      await tx.nonAssetStockMovement.update({
        where: { movementId },
        data: input === null ? { voidedAt: new Date() } : {
          ...details, ...(changesStock ? { quantity, quantityAfter: available } : {}),
        },
      });
      await this.audit.record({
        ...ctx, action: input === null ? "stock.movement.delete" : "stock.movement.update",
        targetType: "non_asset_stock_movement", targetId: String(movementId), result: "success",
        metadata: { stockItemId: String(stockItemId), before, after,
          originalQuantity: String(movement.quantity), correctedQuantity: input === null ? null : String(quantity),
          availableBefore: String(item.quantityAvailable), availableAfter: String(available),
        },
      }, tx);
    });
  }

  updateForm(stockItemId: bigint, movementId: bigint, input: UpdateStockForm, ctx: AuditCtx) {
    return this.correctForm(stockItemId, movementId, input, ctx);
  }

  deleteForm(stockItemId: bigint, movementId: bigint, ctx: AuditCtx) {
    return this.correctForm(stockItemId, movementId, null, ctx);
  }

  async outstandingForEmployee(employeeId: bigint) {
    const groups = await this.prisma.nonAssetStockMovement.groupBy({
      by: ["stockItemId", "movementType"],
      where: {
        employeeId,
        voidedAt: null,
        movementType: { in: [NonAssetStockMovementType.ISSUE, NonAssetStockMovementType.RETURN] },
      },
      _sum: { quantity: true },
    });
    const outstanding = new Map<bigint, Prisma.Decimal>();
    for (const group of groups) {
      const current = outstanding.get(group.stockItemId) ?? new Prisma.Decimal(0);
      const quantity = group._sum.quantity ?? 0;
      outstanding.set(group.stockItemId, group.movementType === NonAssetStockMovementType.ISSUE
        ? current.add(quantity)
        : current.sub(quantity));
    }
    return new Map([...outstanding].filter(([, quantity]) => quantity.gt(0)));
  }

  private async outstandingIssuedToRecipient(
    tx: Prisma.TransactionClient,
    stockItemId: bigint,
    employeeId?: bigint,
    department?: string,
  ): Promise<Prisma.Decimal> {
    const movements = await tx.nonAssetStockMovement.findMany({
      where: {
        stockItemId,
        voidedAt: null,
        movementType: { in: [NonAssetStockMovementType.ISSUE, NonAssetStockMovementType.RETURN] },
        ...(employeeId ? { employeeId } : department ? { department, employeeId: null } : {}),
      },
      select: { movementType: true, quantity: true },
    });
    let net = new Prisma.Decimal(0);
    for (const m of movements) {
      if (m.movementType === NonAssetStockMovementType.ISSUE) {
        net = net.add(m.quantity);
      } else {
        net = net.sub(m.quantity);
      }
    }
    return net;
  }

  private async replayIdempotentMovement(
    idempotencyKey: string,
    client: PrismaClient | Prisma.TransactionClient = this.prisma,
  ) {
    const existing = await client.nonAssetStockMovement.findUnique({
      where: { idempotencyKey },
      include: {
        stockItem: {
          include: {
            category: true,
            purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, poDate: true } },
          },
        },
        ...movementPeople,
      },
    });
    if (!existing) return null;
    if (existing.voidedAt) throw new AppError(ErrorCodes.CONFLICT, "This stock request belongs to a deleted movement", 409);
    const { stockItem, ...movement } = existing;
    const publicMovement = { ...movement, stockItem: stripAssetFinancials(stockItem) };
    return {
      movement: enrichNonAssetStockMovement(publicMovement),
      item: enrichNonAssetStockItem(
        stockItem,
        await this.aggregateTotals(existing.stockItemId, client),
      ),
    };
  }

  private async resolveIdempotency<T>(
    tx: Prisma.TransactionClient,
    idempotencyKey: string | undefined,
    run: () => Promise<T>,
  ): Promise<T> {
    if (!idempotencyKey) return run();
    const existing = await this.replayIdempotentMovement(idempotencyKey, tx);
    if (existing) return existing as T;
    try {
      return await run();
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new IdempotencyConflictError(idempotencyKey);
      }
      throw err;
    }
  }

  private async withIdempotentMutation<T>(
    idempotencyKey: string | undefined,
    run: () => Promise<T>,
  ): Promise<T> {
    const attempts = idempotencyKey ? 6 : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (idempotencyKey) {
        const replay = await this.replayIdempotentMovement(idempotencyKey);
        if (replay) return replay as T;
      }
      try {
        return await run();
      } catch (err) {
        const conflict =
          err instanceof IdempotencyConflictError ||
          (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002");
        if (idempotencyKey && conflict && attempt < attempts - 1) {
          continue;
        }
        if (idempotencyKey && conflict) {
          const replay = await this.replayIdempotentMovement(idempotencyKey);
          if (replay) return replay as T;
        }
        throw err;
      }
    }
    throw new AppError(ErrorCodes.INTERNAL_ERROR, "Idempotent mutation failed", 500);
  }

  private async lockStockItem(tx: Prisma.TransactionClient, stockItemId: bigint) {
    const rows = await tx.$queryRaw<{ stock_item_id: bigint }[]>`
      SELECT stock_item_id FROM non_asset_stock_items
      WHERE stock_item_id = ${stockItemId}
      FOR UPDATE
    `;
    if (!rows.length) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Non-asset stock item not found", 404);
    }
    return tx.nonAssetStockItem.findUniqueOrThrow({
      where: { stockItemId },
      include: {
        category: true,
        purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, poDate: true } },
      },
    });
  }

  async issue(
    stockItemId: bigint,
    input: StockHandoverInput,
    ctx: AuditCtx,
  ) {
    if (!input.employeeId && !input.department?.trim()) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR,
        "Provide an employee or department for issuance",
        422,
      );
    }
    const qty = toDecimal(input.quantity);
    assertPositiveQuantity(qty);

    if (input.employeeId) {
      const emp = await this.prisma.employee.findUnique({ where: { employeeId: input.employeeId } });
      if (!emp?.isActive) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "Employee not found or inactive", 422);
      }
    }

    return this.withIdempotentMutation(input.idempotencyKey, () =>
      this.prisma.$transaction(async (tx) => {
        return this.resolveIdempotency(tx, input.idempotencyKey, async () => {
        const item = await this.lockStockItem(tx, stockItemId);
        const before = item.quantityAvailable;
        const after = before.sub(qty);
        assertNonNegativeAvailable(after);

        const movement = await tx.nonAssetStockMovement.create({
          data: {
            stockItemId,
            movementType: NonAssetStockMovementType.ISSUE,
            quantity: qty,
            quantityBefore: before,
            quantityAfter: after,
            employeeId: input.employeeId,
            department: input.department?.trim() || null,
            performedByUserId: ctx.actorUserId,
            referenceReason: input.referenceReason?.trim(),
            location: input.location || undefined,
            conditionNotes: input.conditionNotes || undefined,
            idempotencyKey: input.idempotencyKey,
          },
          include: movementPeople,
        });

        const updated = await tx.nonAssetStockItem.update({
          where: { stockItemId },
          data: { quantityAvailable: after },
          include: {
            category: true,
            purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, poDate: true } },
          },
        });

        await this.audit.record({
          actorUserId: ctx.actorUserId,
          action: "non_asset_stock.issue",
          targetType: "non_asset_stock_item",
          targetId: String(stockItemId),
          result: "success",
          requestId: ctx.requestId,
          metadata: { quantity: input.quantity, movementId: String(movement.movementId) },
        }, tx);

        return {
          movement: enrichNonAssetStockMovement(movement),
          item: enrichNonAssetStockItem(updated, await this.aggregateTotals(stockItemId, tx)),
        };
        });
      }),
    );
  }

  async returnStock(
    stockItemId: bigint,
    input: StockHandoverInput,
    ctx: AuditCtx,
  ) {
    if (!input.employeeId && !input.department?.trim()) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR,
        "Provide an employee or department for the return",
        422,
      );
    }
    const qty = toDecimal(input.quantity);
    assertPositiveQuantity(qty);

    return this.withIdempotentMutation(input.idempotencyKey, () =>
      this.prisma.$transaction(async (tx) => {
        return this.resolveIdempotency(tx, input.idempotencyKey, async () => {
        const item = await this.lockStockItem(tx, stockItemId);
        const outstanding = await this.outstandingIssuedToRecipient(
          tx,
          stockItemId,
          input.employeeId,
          input.department?.trim(),
        );
        if (qty.gt(outstanding)) {
          throw new AppError(
            ErrorCodes.VALIDATION_ERROR,
            "Return quantity exceeds outstanding issued stock for this recipient",
            422,
          );
        }

        const before = item.quantityAvailable;
        const after = before.add(qty);

        const movement = await tx.nonAssetStockMovement.create({
          data: {
            stockItemId,
            movementType: NonAssetStockMovementType.RETURN,
            quantity: qty,
            quantityBefore: before,
            quantityAfter: after,
            employeeId: input.employeeId,
            department: input.department?.trim() || null,
            performedByUserId: ctx.actorUserId,
            referenceReason: input.referenceReason?.trim(),
            location: input.location || undefined,
            conditionNotes: input.conditionNotes || undefined,
            idempotencyKey: input.idempotencyKey,
          },
          include: movementPeople,
        });

        const updated = await tx.nonAssetStockItem.update({
          where: { stockItemId },
          data: { quantityAvailable: after },
          include: {
            category: true,
            purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, poDate: true } },
          },
        });

        await this.audit.record({
          actorUserId: ctx.actorUserId,
          action: "non_asset_stock.return",
          targetType: "non_asset_stock_item",
          targetId: String(stockItemId),
          result: "success",
          requestId: ctx.requestId,
          metadata: { quantity: input.quantity, movementId: String(movement.movementId) },
        }, tx);

        return {
          movement: enrichNonAssetStockMovement(movement),
          item: enrichNonAssetStockItem(updated, await this.aggregateTotals(stockItemId, tx)),
        };
        });
      }),
    );
  }

  async replenish(
    stockItemId: bigint,
    input: { quantity: number; referenceReason?: string; idempotencyKey?: string },
    ctx: AuditCtx,
  ) {
    const qty = toDecimal(input.quantity);
    assertPositiveQuantity(qty);

    return this.withIdempotentMutation(input.idempotencyKey, () =>
      this.prisma.$transaction(async (tx) => {
        return this.resolveIdempotency(tx, input.idempotencyKey, async () => {
        const item = await this.lockStockItem(tx, stockItemId);
        const before = item.quantityAvailable;
        const after = before.add(qty);

        const movement = await tx.nonAssetStockMovement.create({
          data: {
            stockItemId,
            movementType: NonAssetStockMovementType.REPLENISHMENT,
            quantity: qty,
            quantityBefore: before,
            quantityAfter: after,
            performedByUserId: ctx.actorUserId,
            referenceReason: input.referenceReason?.trim(),
            idempotencyKey: input.idempotencyKey,
          },
          include: {
            employee: { select: { employeeId: true, employeeNumber: true, fullName: true, department: true } },
            performedByUser: { select: { userId: true, displayName: true } },
          },
        });

        const updated = await tx.nonAssetStockItem.update({
          where: { stockItemId },
          data: {
            quantityAvailable: after,
            quantityOnHand: item.quantityOnHand.add(qty),
          },
          include: {
            category: true,
            purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, poDate: true } },
          },
        });

        await this.audit.record({
          actorUserId: ctx.actorUserId,
          action: "non_asset_stock.replenish",
          targetType: "non_asset_stock_item",
          targetId: String(stockItemId),
          result: "success",
          requestId: ctx.requestId,
          metadata: { quantity: input.quantity, movementId: String(movement.movementId) },
        });

        return {
          movement: enrichNonAssetStockMovement(movement),
          item: enrichNonAssetStockItem(updated, await this.aggregateTotals(stockItemId, tx)),
        };
        });
      }),
    );
  }

  async writeOff(
    stockItemId: bigint,
    input: { quantity: number; referenceReason?: string; idempotencyKey?: string },
    ctx: AuditCtx,
  ) {
    const qty = toDecimal(input.quantity);
    assertPositiveQuantity(qty);

    return this.withIdempotentMutation(input.idempotencyKey, () =>
      this.prisma.$transaction(async (tx) => {
        return this.resolveIdempotency(tx, input.idempotencyKey, async () => {
        const item = await this.lockStockItem(tx, stockItemId);
        const before = item.quantityAvailable;
        const after = before.sub(qty);
        assertNonNegativeAvailable(after);

        const movement = await tx.nonAssetStockMovement.create({
          data: {
            stockItemId,
            movementType: NonAssetStockMovementType.WRITE_OFF,
            quantity: qty,
            quantityBefore: before,
            quantityAfter: after,
            performedByUserId: ctx.actorUserId,
            referenceReason: input.referenceReason?.trim(),
            idempotencyKey: input.idempotencyKey,
          },
          include: {
            employee: { select: { employeeId: true, employeeNumber: true, fullName: true, department: true } },
            performedByUser: { select: { userId: true, displayName: true } },
          },
        });

        const updated = await tx.nonAssetStockItem.update({
          where: { stockItemId },
          data: { quantityAvailable: after },
          include: {
            category: true,
            purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, poDate: true } },
          },
        });

        await this.audit.record({
          actorUserId: ctx.actorUserId,
          action: "non_asset_stock.write_off",
          targetType: "non_asset_stock_item",
          targetId: String(stockItemId),
          result: "success",
          requestId: ctx.requestId,
          metadata: { quantity: input.quantity, movementId: String(movement.movementId) },
        }, tx);

        return {
          movement: enrichNonAssetStockMovement(movement),
          item: enrichNonAssetStockItem(updated, await this.aggregateTotals(stockItemId, tx)),
        };
        });
      }),
    );
  }
}
