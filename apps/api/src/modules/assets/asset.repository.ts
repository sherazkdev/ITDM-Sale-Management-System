import type { Prisma, PrismaClient } from "@prisma/client";
import type { PaginationQuery } from "../../shared/http/pagination.schema.js";
import { resolveListOrderBy } from "../../shared/http/list-sort.js";
import { assetInventoryRelations } from "./asset-inventory-details.js";

export class AssetRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: Prisma.AssetCreateInput, client: Prisma.TransactionClient = this.prisma) {
    return client.asset.create({ data });
  }

  findById(assetId: bigint) {
    return this.prisma.asset.findUnique({
      where: { assetId },
      include: { category: true, ...assetInventoryRelations },
    });
  }

  findByCode(assetCode: string) {
    return this.prisma.asset.findUnique({ where: { assetCode } });
  }

  updateMetadata(assetId: bigint, data: Prisma.AssetUpdateInput, client: Prisma.TransactionClient = this.prisma) {
    return client.asset.update({ where: { assetId }, data });
  }

  /** Conditional update: only an IN_STOCK row is retired (closes the check-then-update race). */
  async retire(assetId: bigint) {
    const result = await this.prisma.asset.updateMany({
      where: { assetId, assetStatus: "IN_STOCK" },
      data: { assetStatus: "RETIRED", currentAssigneeEmployeeId: null },
    });
    if (result.count === 0) return null;
    return this.prisma.asset.findUnique({ where: { assetId } });
  }

  listHistory(assetId: bigint) {
    return this.prisma.assetTransaction.findMany({
      where: { assetId },
      orderBy: { transactionDate: "asc" },
      include: {
        employee: {
          select: {
            employeeId: true,
            employeeNumber: true,
            fullName: true,
            department: true,
            designation: true,
          },
        },
        movementDocument: { omit: { idempotencyKey: true } },
      },
    });
  }

  async list(query: PaginationQuery, filters: {
    search?: string;
    categoryId?: bigint;
    status?: string;
    assigneeEmployeeId?: bigint;
  }) {
    const where = {
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.status ? { assetStatus: filters.status } : {}),
      ...(filters.assigneeEmployeeId !== undefined
        ? { currentAssigneeEmployeeId: filters.assigneeEmployeeId }
        : {}),
      ...(filters.search
        ? {
            OR: [
              { assetCode: { contains: filters.search, mode: "insensitive" as const } },
              { assetName: { contains: filters.search, mode: "insensitive" as const } },
              { serialNumber: { contains: filters.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.asset.findMany({
        where,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: resolveListOrderBy(
          ["assetCode", "assetName", "assetStatus", "assetId"],
          query,
          { assetCode: "asc" },
        ),
        include: { category: true, ...assetInventoryRelations },
      }),
      this.prisma.asset.count({ where }),
    ]);
    return { items, total };
  }

  lockAssetForUpdate(tx: Prisma.TransactionClient, assetId: bigint) {
    return tx.$queryRaw<{ asset_id: bigint }[]>`
      SELECT asset_id FROM assets WHERE asset_id = ${assetId} FOR UPDATE
    `;
  }
}
