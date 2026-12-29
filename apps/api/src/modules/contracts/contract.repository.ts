import type { Prisma, PrismaClient } from "@prisma/client";
import type { PaginationQuery } from "../../shared/http/pagination.schema.js";
import { resolveListOrderBy } from "../../shared/http/list-sort.js";

export const contractRelations = {
  vendor: true,
  department: { select: { departmentId: true, departmentName: true } },
  endUser: { select: { employeeId: true, employeeNumber: true, fullName: true } },
} satisfies Prisma.ContractInclude;

export class ContractRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: Prisma.ContractUncheckedCreateInput, tx: Prisma.TransactionClient) {
    return tx.contract.create({ data, include: contractRelations });
  }

  findById(contractId: bigint, tx: Prisma.TransactionClient = this.prisma) {
    return tx.contract.findUnique({
      where: { contractId },
      include: contractRelations,
    });
  }

  update(contractId: bigint, data: Prisma.ContractUncheckedUpdateInput, tx: Prisma.TransactionClient) {
    return tx.contract.update({ where: { contractId }, data, include: contractRelations });
  }

  countPurchaseOrders(contractId: bigint, tx: Prisma.TransactionClient) {
    return tx.purchaseOrder.count({ where: { contractId } });
  }

  /** Invoices (with payments) on every PO linked to the contract — for the financial summary. */
  listInvoicesForContract(contractId: bigint) {
    return this.prisma.invoice.findMany({
      where: { purchaseOrder: { contractId } },
      include: {
        payments: { select: { amount: true } },
        purchaseOrder: { select: { purchaseOrderId: true, poNumber: true } },
      },
      orderBy: { invoiceDate: "asc" },
    });
  }

  listPurchaseOrders(contractId: bigint) {
    return this.prisma.purchaseOrder.findMany({
      where: { contractId },
      orderBy: { poDate: "desc" },
    });
  }

  async list(query: PaginationQuery, filters: { vendorId?: bigint; expiringBefore?: Date; search?: string }) {
    const where: Prisma.ContractWhereInput = {
      ...(filters.search ? { OR: [
        { contractNumber: { contains: filters.search, mode: "insensitive" } },
        { vendor: { vendorName: { contains: filters.search, mode: "insensitive" } } },
      ] } : {}),
      ...(filters.vendorId ? { vendorId: filters.vendorId } : {}),
      ...(filters.expiringBefore ? { expiryDate: { lte: filters.expiringBefore } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.contract.findMany({
        where,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: resolveListOrderBy(
          ["contractNumber", "startDate", "expiryDate", "contractId"],
          query,
          { expiryDate: "asc" },
        ),
        include: contractRelations,
      }),
      this.prisma.contract.count({ where }),
    ]);
    return { items, total };
  }
}
