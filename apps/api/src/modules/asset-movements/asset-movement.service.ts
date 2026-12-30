import { AssetMovementDocumentType, AssetTransactionType, Prisma } from "@prisma/client";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import {
  AssetStatus,
  assertIssueEligible,
  assertReturnEligible,
} from "../../shared/domain/asset-status.js";
import { runInTransaction } from "../../shared/db/transaction.js";
import type { AuditService } from "../../shared/audit/audit.service.js";
import type { PrismaClient } from "@prisma/client";
import { assetInventoryRelations, withInventoryDetails } from "../assets/asset-inventory-details.js";

import { assetMovementEffects } from "./asset-movement-corrections.js";
import type { UpdateAssetForm } from "./asset-movement.schema.js";
import type { PaginationQuery } from "../../shared/http/pagination.schema.js";

type MovementActor = { userId: bigint; requestId?: string };
type MovementLine = { assetId: bigint; conditionNotes?: string };

export class AssetMovementService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  private ensureUniqueAssetIds(lines: MovementLine[]) {
    const ids = lines.map((l) => l.assetId.toString());
    if (new Set(ids).size !== ids.length) {
      throw new AppError(ErrorCodes.CONFLICT, "Duplicate asset in movement payload", 409);
    }
  }

  private sortedAssetIds(lines: MovementLine[]): bigint[] {
    return [...lines.map((l) => l.assetId)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }

  private resolveReceivingDepartment(
    explicit: string | undefined,
    employeeDepartment: string | null,
  ): string {
    const fromInput = explicit?.trim();
    const fromEmployee = employeeDepartment?.trim();
    const resolved = (fromInput || fromEmployee || "").trim();
    if (!resolved) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR,
        "Receiving department is required for asset issuance",
        422,
      );
    }
    return resolved;
  }

  async issueAssets(
    input: {
      employeeId: bigint;
      receivingDepartment?: string;
      referenceNumber?: string;
      location?: string;
      occurredAt?: string;
      idempotencyKey?: string;
      assets: MovementLine[];
    },
    actor: { userId: bigint; requestId?: string },
  ) {
    this.ensureUniqueAssetIds(input.assets);
    const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();

    const employee = await this.prisma.employee.findUnique({
      where: { employeeId: input.employeeId },
      include: { departmentRef: true },
    });
    if (!employee || !employee.isActive) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, "Employee not found or inactive", 422);
    }
    const employeeDepartment = employee.departmentRef?.departmentName ?? employee.department ?? null;
    const receivingDepartment = this.resolveReceivingDepartment(
      input.receivingDepartment,
      employeeDepartment,
    );

    return this.createDocument(async (tx) => {
      for (const assetId of this.sortedAssetIds(input.assets)) {
        await tx.$queryRaw`SELECT asset_id FROM assets WHERE asset_id = ${assetId} FOR UPDATE`;
      }

      const document = await tx.assetMovementDocument.create({
        data: {
          documentType: AssetMovementDocumentType.ISSUANCE,
          referenceNumber: input.referenceNumber,
          location: input.location || undefined,
          employeeId: input.employeeId,
          receivingDepartment,
          processedByUserId: actor.userId,
          occurredAt,
          idempotencyKey: input.idempotencyKey,
        },
      });

      for (const line of input.assets) {
        const asset = await tx.asset.findUnique({ where: { assetId: line.assetId } });
        if (!asset) {
          throw new AppError(ErrorCodes.NOT_FOUND, `Asset ${line.assetId} not found`, 404);
        }
        try {
          assertIssueEligible(asset.assetStatus);
        } catch {
          throw new AppError(ErrorCodes.CONFLICT, `Asset ${asset.assetCode} is not available to issue`, 409);
        }
        if (asset.currentAssigneeEmployeeId) {
          throw new AppError(ErrorCodes.CONFLICT, `Asset ${asset.assetCode} already assigned`, 409);
        }

        const transaction = await tx.assetTransaction.create({
          data: {
            assetId: line.assetId,
            employeeId: input.employeeId,
            transactionType: AssetTransactionType.ISSUE,
            transactionDate: occurredAt,
            receivingDepartment,
            conditionNotes: line.conditionNotes,
            referenceNumber: input.referenceNumber,
            processedByUserId: actor.userId,
            movementDocumentId: document.documentId,
          },
        });

        await tx.assetMovementDocumentLine.create({
          data: {
            documentId: document.documentId,
            assetId: line.assetId,
            transactionId: transaction.transactionId,
          },
        });

        await tx.asset.update({
          where: { assetId: line.assetId },
          data: {
            assetStatus: AssetStatus.issued,
            currentAssigneeEmployeeId: input.employeeId,
          },
        });
      }

      await this.audit.record({
        actorUserId: actor.userId,
        action: "asset.issue",
        targetType: "asset_movement_document",
        targetId: String(document.documentId),
        result: "success",
        requestId: actor.requestId,
      }, tx);

      return this.getDocument(document.documentId, tx);
    });
  }

  async returnAssets(
    input: {
      employeeId: bigint;
      referenceNumber?: string;
      location?: string;
      occurredAt?: string;
      idempotencyKey?: string;
      assets: MovementLine[];
    },
    actor: { userId: bigint; requestId?: string },
  ) {
    this.ensureUniqueAssetIds(input.assets);
    const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();

    return this.createDocument(async (tx) => {
      for (const assetId of this.sortedAssetIds(input.assets)) {
        await tx.$queryRaw`SELECT asset_id FROM assets WHERE asset_id = ${assetId} FOR UPDATE`;
      }

      const document = await tx.assetMovementDocument.create({
        data: {
          documentType: AssetMovementDocumentType.RETURN,
          referenceNumber: input.referenceNumber,
          location: input.location || undefined,
          employeeId: input.employeeId,
          processedByUserId: actor.userId,
          occurredAt,
          idempotencyKey: input.idempotencyKey,
        },
      });

      for (const line of input.assets) {
        const asset = await tx.asset.findUnique({ where: { assetId: line.assetId } });
        if (!asset) {
          throw new AppError(ErrorCodes.NOT_FOUND, `Asset ${line.assetId} not found`, 404);
        }
        try {
          assertReturnEligible(asset.assetStatus);
        } catch {
          throw new AppError(ErrorCodes.CONFLICT, `Asset ${asset.assetCode} is not issued`, 409);
        }
        if (asset.currentAssigneeEmployeeId !== input.employeeId) {
          throw new AppError(
            ErrorCodes.CONFLICT,
            `Asset ${asset.assetCode} is not held by the specified employee`,
            409,
          );
        }

        const transaction = await tx.assetTransaction.create({
          data: {
            assetId: line.assetId,
            employeeId: input.employeeId,
            transactionType: AssetTransactionType.RETURN,
            transactionDate: occurredAt,
            conditionNotes: line.conditionNotes,
            referenceNumber: input.referenceNumber,
            processedByUserId: actor.userId,
            movementDocumentId: document.documentId,
          },
        });

        await tx.assetMovementDocumentLine.create({
          data: {
            documentId: document.documentId,
            assetId: line.assetId,
            transactionId: transaction.transactionId,
          },
        });

        await tx.asset.update({
          where: { assetId: line.assetId },
          data: {
            assetStatus: AssetStatus.inStock,
            currentAssigneeEmployeeId: null,
          },
        });
      }

      await this.audit.record({
        actorUserId: actor.userId,
        action: "asset.return",
        targetType: "asset_movement_document",
        targetId: String(document.documentId),
        result: "success",
        requestId: actor.requestId,
      }, tx);

      return this.getDocument(document.documentId, tx);
    });
  }

  private async createDocument<T>(run: (tx: Prisma.TransactionClient) => Promise<T>) {
    try {
      return await runInTransaction(this.prisma, run);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" &&
          Array.isArray(error.meta?.target) && error.meta.target.includes("idempotency_key")) {
        throw new AppError(ErrorCodes.CONFLICT, "This inventory request was already recorded", 409);
      }
      throw error;
    }
  }

  async listForms(documentType: AssetMovementDocumentType, pagination: PaginationQuery, search: string) {
    const matches = { contains: search, mode: "insensitive" } as const;
    const id = /^[1-9]\d{0,17}$/.test(search) ? BigInt(search) : undefined;
    const where: Prisma.AssetMovementDocumentWhereInput = {
      documentType, voidedAt: null,
      ...(search && { OR: [
        ...(id ? [{ documentId: id }] : []),
        { referenceNumber: matches },
        { employee: { fullName: matches } }, { employee: { employeeNumber: matches } },
        { lines: { some: { asset: { OR: [{ assetCode: matches }, { assetName: matches }] } } } },
      ] }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.assetMovementDocument.findMany({
        where, orderBy: { documentId: "desc" },
        skip: (pagination.page - 1) * pagination.pageSize, take: pagination.pageSize,
        select: { documentId: true, referenceNumber: true, occurredAt: true,
          employee: { select: { fullName: true, employeeNumber: true } },
        },
      }),
      this.prisma.assetMovementDocument.count({ where }),
    ]);
    return { items, total };
  }

  private async lockDocument(tx: Prisma.TransactionClient, documentId: bigint, type: AssetMovementDocumentType) {
    await tx.$queryRaw`SELECT 1 FROM asset_movement_documents WHERE document_id = ${documentId} FOR UPDATE`;
    const doc = await tx.assetMovementDocument.findFirst({
      where: { documentId, documentType: type, voidedAt: null },
      include: { lines: { include: { transaction: true } } },
    });
    if (!doc) throw new AppError(ErrorCodes.NOT_FOUND, "Movement document not found", 404);
    return doc;
  }

  updateForm(documentId: bigint, type: AssetMovementDocumentType, input: UpdateAssetForm, actor: MovementActor) {
    return runInTransaction(this.prisma, async (tx) => {
      const doc = await this.lockDocument(tx, documentId, type);
      const { conditions, location, referenceNumber, receivingDepartment } = input;
      if (receivingDepartment !== undefined && type !== AssetMovementDocumentType.ISSUANCE) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "Only fixed asset issuances have an editable receiving department", 422);
      }
      const before: Record<string, string | null> = {};
      const after: Record<string, string | null> = {};
      const header = { location, referenceNumber, receivingDepartment };
      for (const key of Object.keys(header) as (keyof typeof header)[]) {
        if (header[key] !== undefined) {
          before[key] = doc[key];
          after[key] = header[key] ?? null;
        }
      }
      if (Object.keys(after).length) await tx.assetMovementDocument.update({ where: { documentId }, data: header });
      if (referenceNumber !== undefined || receivingDepartment !== undefined) {
        const linkedIds = doc.lines.flatMap(({ assetId, transaction }) =>
          transaction?.movementDocumentId === documentId && transaction.assetId === assetId ? [transaction.transactionId] : []);
        if (!linkedIds.length || linkedIds.length !== doc.lines.length) {
          throw new AppError(ErrorCodes.CONFLICT, "The saved custody history is incomplete", 409);
        }
        await tx.assetTransaction.updateMany({
          where: { transactionId: { in: linkedIds } }, data: { referenceNumber, receivingDepartment },
        });
      }
      const conditionChanges = [];
      if (conditions) {
        this.ensureUniqueAssetIds(conditions.map(({ assetId }) => ({ assetId })));
        for (const { assetId, conditionNotes } of conditions) {
          const transaction = doc.lines.find((line) => line.assetId === assetId)?.transaction;
          if (transaction?.movementDocumentId !== documentId || transaction.assetId !== assetId) {
            throw new AppError(ErrorCodes.CONFLICT, "Condition can only be edited for an existing transaction on this form", 409);
          }
          conditionChanges.push({ assetId: String(assetId), before: transaction.conditionNotes, after: conditionNotes });
          await tx.assetTransaction.update({ where: { transactionId: transaction.transactionId }, data: { conditionNotes } });
        }
      }
      await this.audit.record({
        actorUserId: actor.userId, requestId: actor.requestId, action: "asset.movement.update",
        targetType: "asset_movement_document", targetId: String(documentId), result: "success",
        metadata: { before, after, conditions: conditionChanges },
      }, tx);
    });
  }

  deleteForm(documentId: bigint, type: AssetMovementDocumentType, actor: MovementActor) {
    return runInTransaction(this.prisma, async (tx) => {
      const doc = await this.lockDocument(tx, documentId, type);
      for (const assetId of this.sortedAssetIds(doc.lines)) {
        await tx.$queryRaw`SELECT asset_id FROM assets WHERE asset_id = ${assetId} FOR UPDATE`;
      }
      const lines = await tx.assetMovementDocumentLine.findMany({
        where: { documentId }, include: { asset: true, transaction: true },
      });
      const { reason, effects } = await assetMovementEffects(tx, doc, lines);
      if (reason) throw new AppError(ErrorCodes.CONFLICT, reason, 409);
      for (const effect of effects) {
        await tx.asset.update({ where: { assetId: effect.assetId },
          data: { assetStatus: effect.status, currentAssigneeEmployeeId: effect.holder } });
      }
      await tx.assetMovementDocument.update({ where: { documentId }, data: { voidedAt: new Date() } });
      await this.audit.record({
        actorUserId: actor.userId, requestId: actor.requestId, action: "asset.movement.delete",
        targetType: "asset_movement_document", targetId: String(documentId), result: "success",
        metadata: { type, employeeId: doc.employeeId?.toString() ?? null, assets: effects.map((effect) => String(effect.assetId)) },
      }, tx);
    });
  }

  async getDocument(documentId: bigint, client: Prisma.TransactionClient = this.prisma) {
    const doc = await client.assetMovementDocument.findUnique({
      where: { documentId },
      include: {
        lines: {
          orderBy: { documentLineId: "asc" },
          include: { asset: { include: assetInventoryRelations }, transaction: true },
        },
        employee: {
          select: {
            employeeId: true,
            employeeNumber: true,
            fullName: true,
            department: true,
            designation: true,
          },
        },
        processedByUser: { select: { displayName: true } },
      },
    });
    if (!doc || doc.voidedAt) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Movement document not found", 404);
    }
    const { idempotencyKey: _key, ...record } = doc;
    return {
      ...record,
      deleteRestriction: (await assetMovementEffects(client, doc, doc.lines)).reason,
      lines: doc.lines.map((line) => ({ ...line, asset: withInventoryDetails(line.asset) })),
    };
  }

  async getCurrentHolder(assetId: bigint) {
    const asset = await this.prisma.asset.findUnique({
      where: { assetId },
      include: {
        currentAssignee: {
          select: {
            employeeId: true,
            employeeNumber: true,
            fullName: true,
            department: true,
            designation: true,
          },
        },
      },
    });
    if (!asset) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found", 404);
    }
    return {
      assetId: asset.assetId,
      assetCode: asset.assetCode,
      assetStatus: asset.assetStatus,
      holder: asset.currentAssignee,
    };
  }
}
