import { Prisma } from "@prisma/client";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { BudgetTransactionType, REPORTING_CURRENCY } from "../../shared/domain/financial-rules.js";
import { budgetDisplayTotals, localOverBudgetWarning, computeBudgetUsdMetrics } from "../../shared/domain/budget-metrics.js";
import { toDecimal, sumDecimals } from "../../shared/money/decimal-math.js";
import { runInTransaction } from "../../shared/db/transaction.js";
import type { AuditService } from "../../shared/audit/audit.service.js";
import { recordFinancialCorrectionAudit } from "../../shared/audit/financial-correction-audit.js";
import type { z } from "zod";
import type { createBudgetAllocationSchema } from "./budget.schema.js";
import type { correctBudgetAllocationSchema } from "../financial-corrections/financial-correction.schema.js";
import type { PrismaClient } from "@prisma/client";
import type { PaginationQuery } from "../../shared/http/pagination.schema.js";

function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

type CreateAllocation = z.infer<typeof createBudgetAllocationSchema>;
type CorrectAllocation = z.infer<typeof correctBudgetAllocationSchema>;
type AllocationDetails = Pick<CreateAllocation, "budgetHead" | "allocateFor" | "pkrPerUsd" | "plnPerUsd">;

function allocationDetailsData(input: AllocationDetails) {
  return { budgetHead: input.budgetHead, allocateFor: input.allocateFor,
    pkrPerUsd: input.pkrPerUsd == null ? input.pkrPerUsd : toDecimal(input.pkrPerUsd),
    plnPerUsd: input.plnPerUsd == null ? input.plnPerUsd : toDecimal(input.plnPerUsd) };
}

function allocationDetailsValues(input: AllocationDetails) {
  return { budgetHead: input.budgetHead, allocateFor: input.allocateFor, pkrPerUsd: input.pkrPerUsd, plnPerUsd: input.plnPerUsd };
}

function checkAllocationDetails(category: string, currency: string, details: AllocationDetails) {
  if (Object.values(details).every((value) => value == null)) return;
  if (category !== "OPEX" && category !== "CAPEX") {
    throw new AppError(ErrorCodes.VALIDATION_ERROR, "Choose OPEX or CAPEX for allocation details", 422);
  }
  if (currency !== REPORTING_CURRENCY) {
    throw new AppError(ErrorCodes.VALIDATION_ERROR, "Allocation details require a USD allocation", 422);
  }
}

export class BudgetService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  async createFinancialYear(input: {
    yearName: string;
    startDate: string;
    endDate: string;
    status: string;
  }) {
    const start = parseDateOnly(input.startDate);
    const end = parseDateOnly(input.endDate);
    if (end.getTime() < start.getTime()) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, "End date before start date", 422);
    }
    try {
      return await this.prisma.financialYear.create({
        data: {
          yearName: input.yearName.trim(),
          startDate: start,
          endDate: end,
          status: input.status,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError(ErrorCodes.CONFLICT, "Financial year name exists", 409);
      }
      throw err;
    }
  }

  listFinancialYears() {
    return this.prisma.financialYear.findMany({ orderBy: { startDate: "desc" } });
  }

  async createAllocation(input: CreateAllocation) {
    const currency = input.currency.toUpperCase();
    if (currency !== REPORTING_CURRENCY) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR,
        "Annual budget allocations must be recorded in USD",
        422,
      );
    }
    checkAllocationDetails(input.budgetCategory, currency, allocationDetailsValues(input));
    try {
      const row = await this.prisma.budgetAllocation.create({
        data: {
          financialYear: { connect: { financialYearId: input.financialYearId } },
          budgetCategory: input.budgetCategory,
          allocatedAmount: toDecimal(input.allocatedAmount),
          currency,
          ...allocationDetailsData(input),
        },
      });
      return { ...row, ...budgetDisplayTotals(row) };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "Financial year not found", 422);
      }
      throw err;
    }
  }

  async listAllocations(financialYearId?: bigint) {
    const rows = await this.prisma.budgetAllocation.findMany({
      where: financialYearId ? { financialYearId } : undefined,
      orderBy: { budgetId: "asc" },
    });
    return rows.map((row) => ({ ...row, ...budgetDisplayTotals(row) }));
  }

  async searchAllocations(query: PaginationQuery, search: string, financialYearId?: bigint) {
    const where: Prisma.BudgetAllocationWhereInput = {
      financialYearId,
      ...(search ? { OR: [
        { budgetCategory: { contains: search, mode: "insensitive" } },
        { budgetHead: { contains: search, mode: "insensitive" } },
        { allocateFor: { contains: search, mode: "insensitive" } },
        ...(/^\d{1,18}$/.test(search) ? [{ budgetId: BigInt(search) }] : []),
      ] } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.budgetAllocation.findMany({ where, orderBy: { budgetId: "asc" }, take: query.pageSize, skip: (query.page - 1) * query.pageSize }),
      this.prisma.budgetAllocation.count({ where }),
    ]);
    return { items: items.map((row) => ({ ...row, ...budgetDisplayTotals(row) })), total };
  }

  /** Admin-only manual ledger append — does not replace invoice post/payment ledger rows. */
  async appendLedgerEntry(
    input: {
      correctionReason: string;
      budgetId: bigint;
      transactionType: string;
      amount: number;
      transactionDate: string;
      purchaseOrderId?: bigint;
      invoiceId?: bigint;
      remarks?: string;
    },
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    const type = (input.transactionType || BudgetTransactionType.manual).toUpperCase();
    if (
      type === BudgetTransactionType.committedInvoice ||
      type === BudgetTransactionType.actualPayment
    ) {
      throw new AppError(
        ErrorCodes.POLICY_NOT_APPROVED,
        "Committed and actual ledger rows must come from invoice post and payment workflows",
        403,
      );
    }

    const allocation = await this.prisma.budgetAllocation.findUnique({
      where: { budgetId: input.budgetId },
    });
    if (!allocation) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Budget allocation not found", 404);
    }

    return runInTransaction(this.prisma, async (tx) => {
      const row = await tx.budgetTransaction.create({
        data: {
          budget: { connect: { budgetId: input.budgetId } },
          transactionType: type,
          amount: toDecimal(input.amount),
          transactionDate: parseDateOnly(input.transactionDate),
          purchaseOrder: input.purchaseOrderId
            ? { connect: { purchaseOrderId: input.purchaseOrderId } }
            : undefined,
          invoice: input.invoiceId ? { connect: { invoiceId: input.invoiceId } } : undefined,
          remarks: input.remarks,
        },
      });
      await recordFinancialCorrectionAudit(this.audit, {
        actorUserId: auditContext.actorUserId,
        requestId: auditContext.requestId,
        result: "success",
        payload: {
          entityType: "budget_transaction",
          recordId: String(row.budgetTransactionId),
          correctionReason: input.correctionReason,
          actionType: "manual_ledger_append",
          before: {},
          after: {
            transactionType: row.transactionType,
            amount: row.amount.toString(),
            transactionDate: row.transactionDate.toISOString().slice(0, 10),
            remarks: row.remarks ?? null,
          },
          changedFields: ["created"],
          relatedIds: {
            budgetId: String(input.budgetId),
            purchaseOrderId: input.purchaseOrderId ? String(input.purchaseOrderId) : null,
            invoiceId: input.invoiceId ? String(input.invoiceId) : null,
          },
        },
      });
      return row;
    });
  }

  async correctAllocation(
    budgetId: bigint,
    input: CorrectAllocation,
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    return runInTransaction(this.prisma, async (tx) => {
      await tx.$queryRaw`SELECT budget_id FROM budget_allocations WHERE budget_id = ${budgetId} FOR NO KEY UPDATE`;
      const allocation = await tx.budgetAllocation.findUnique({ where: { budgetId } });
      if (!allocation) throw new AppError(ErrorCodes.NOT_FOUND, "Budget allocation not found", 404);

      const data = { ...allocationDetailsData(input), budgetCategory: input.budgetCategory?.trim(),
        allocatedAmount: input.allocatedAmount === undefined ? undefined : toDecimal(input.allocatedAmount) };
      const before = {
        budgetCategory: allocation.budgetCategory, allocatedAmount: allocation.allocatedAmount.toString(),
        currency: allocation.currency, budgetHead: allocation.budgetHead, allocateFor: allocation.allocateFor,
        pkrPerUsd: allocation.pkrPerUsd?.toString() ?? null, plnPerUsd: allocation.plnPerUsd?.toString() ?? null,
      };
      const after = { ...before };
      const changedFields: string[] = [];
      for (const field of Object.keys(data) as (keyof typeof data)[]) {
        const value = data[field];
        if (value === undefined) continue;
        const next = value?.toString() ?? null;
        if (next === before[field]) continue;
        Object.assign(after, { [field]: next });
        changedFields.push(field);
      }
      if (!changedFields.length) throw new AppError(ErrorCodes.VALIDATION_ERROR, "No changes to apply", 422);
      checkAllocationDetails(after.budgetCategory, after.currency, allocationDetailsValues(after));
      const updated = await tx.budgetAllocation.update({ where: { budgetId }, data });
      await recordFinancialCorrectionAudit(this.audit, {
        ...auditContext, result: "success", payload: {
          entityType: "budget_allocation", recordId: String(budgetId),
          correctionReason: input.correctionReason, actionType: "allocation_correction",
          before, after, changedFields, relatedIds: { financialYearId: String(updated.financialYearId) },
        },
      }, tx);
      return { ...updated, ...budgetDisplayTotals(updated) };
    });
  }

  async getSummary(budgetId: bigint) {
    const allocation = await this.prisma.budgetAllocation.findUnique({
      where: { budgetId },
      include: { budgetTransactions: true, financialYear: true },
    });
    if (!allocation) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Budget allocation not found", 404);
    }

    const allocated = toDecimal(allocation.allocatedAmount);
    const metrics = computeBudgetUsdMetrics({
      allocatedAmount: allocated,
      currency: allocation.currency,
      transactions: allocation.budgetTransactions,
    });

    const manualRows = allocation.budgetTransactions.filter(
      (t) =>
        t.transactionType !== BudgetTransactionType.committedInvoice &&
        t.transactionType !== BudgetTransactionType.actualPayment,
    );
    const manualLedgerTotal = sumDecimals(manualRows.map((t) => t.amount));

    return {
      budgetId: allocation.budgetId,
      budgetHead: allocation.budgetHead,
      allocateFor: allocation.allocateFor,
      pkrPerUsd: allocation.pkrPerUsd,
      plnPerUsd: allocation.plnPerUsd,
      ...budgetDisplayTotals(allocation),
      overBudgetWarning: localOverBudgetWarning(metrics.allocatedUsd, metrics.utilizedUsd),
      budgetCategory: allocation.budgetCategory,
      currency: allocation.currency,
      reportingCurrency: REPORTING_CURRENCY,
      allocatedAmount: allocated,
      allocatedUsdReporting: metrics.allocatedUsd,
      utilizedUsd: metrics.utilizedUsd,
      committedUsd: metrics.committedUsd,
      committedUsdProvisional: metrics.committedUsdProvisional,
      actualPaidUsd: metrics.actualPaidUsd,
      actualUsdProvisional: metrics.actualUsdProvisional,
      remainingUsd: metrics.remainingUsd,
      utilizationPercent: metrics.utilizationPercent,
      manualLedgerTotal,
      financialYear: allocation.financialYear,
      transactions: allocation.budgetTransactions,
      semanticsNote: metrics.semanticsNote,
      provisionalNote: metrics.provisionalNote,
    };
  }

  autoCommitFromPoBlocked(): never {
    throw new AppError(
      ErrorCodes.POLICY_NOT_APPROVED,
      "Automatic budget commitment from PO is not used — commitment occurs on invoice post (Wave 2)",
      403,
    );
  }

  async getUsageByPurchaseOrder(purchaseOrderId: bigint) {
    const po = await this.prisma.purchaseOrder.findUnique({ where: { purchaseOrderId } });
    if (!po) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Purchase order not found", 404);
    }
    const transactions = await this.prisma.budgetTransaction.findMany({
      where: { purchaseOrderId },
      include: { budget: { include: { financialYear: true } }, invoice: true },
      orderBy: { transactionDate: "desc" },
    });
    return {
      purchaseOrderId,
      reportingCurrency: REPORTING_CURRENCY,
      transactions,
    };
  }

  async getUsageByVendor(vendorId: bigint) {
    const vendor = await this.prisma.vendor.findUnique({ where: { vendorId } });
    if (!vendor) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Vendor not found", 404);
    }
    const transactions = await this.prisma.budgetTransaction.findMany({
      where: { purchaseOrder: { vendorId } },
      include: {
        budget: { include: { financialYear: true } },
        purchaseOrder: true,
        invoice: true,
      },
      orderBy: { transactionDate: "desc" },
      take: 500,
    });
    return {
      vendorId,
      reportingCurrency: REPORTING_CURRENCY,
      transactions,
    };
  }
}
