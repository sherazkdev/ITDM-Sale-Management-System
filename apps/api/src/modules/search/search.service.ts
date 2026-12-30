import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import type { Prisma, PrismaClient } from "@prisma/client";
import { sumDecimals, toDecimal } from "../../shared/money/decimal-math.js";
import { listDocumentsForOwner } from "../../shared/documents/document-owner.js";
import {
  canViewAssetPurchaseCosts,
  canViewBudgetFinancials,
  canViewInvoiceFinancials,
} from "../../shared/auth/finance-access.js";
import { enrichNonAssetStockItem } from "../non-asset-stock/non-asset-stock.presenter.js";
import { computeBudgetUsdMetrics } from "../../shared/domain/budget-metrics.js";
import { BudgetTransactionType } from "../../shared/domain/financial-rules.js";
import { classifyOrder } from "../../shared/domain/po-classification.js";
import { scheduleDueState, todayInTimeZone } from "../../shared/domain/calendar-months.js";

const SEARCH_BUDGET_SEMANTICS =
  "Allocation figures match the Budget module: Utilized = posted invoices (USD), Actual = payments (USD), Remaining = Allocated − Utilized. Payments never reduce Remaining a second time. 'This PO' shows this order's own posted and paid amounts.";

import { globalSearch } from "./global-search.js";

export class SearchService {
  constructor(private readonly prisma: PrismaClient) {}

  search(input: Parameters<typeof globalSearch>[1], permissions: Set<string>) {
    return globalSearch(this.prisma, input, permissions);
  }

  async byPurchaseOrderNumber(poNumber: string, viewerPermissions?: Set<string>) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { poNumber: poNumber.trim() },
      include: {
        vendor: true,
        contract: true,
        lines: true,
        invoices: { include: { payments: true } },
        assets: true,
        nonAssetStockItems: {
          include: {
            category: { select: { categoryId: true, categoryName: true } },
            purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, poDate: true } },
          },
          take: 200,
        },
        budgetTransactions: { include: { budget: { include: { financialYear: true } } } },
      },
    });
    if (!po) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Purchase order not found", 404);
    }

    const poIdStr = String(po.purchaseOrderId);
    const poDocuments = await listDocumentsForOwner(this.prisma, "purchase_order", poIdStr);
    const contractDocuments =
      po.contractId !== null
        ? await listDocumentsForOwner(this.prisma, "contract", String(po.contractId))
        : [];

    const assetIds = po.assets.map((a) => a.assetId);
    const movements =
      assetIds.length === 0
        ? []
        : await this.prisma.assetTransaction.findMany({
            where: { assetId: { in: assetIds }, OR: [{ movementDocumentId: null }, { movementDocument: { voidedAt: null } }] },
            orderBy: { transactionDate: "desc" },
            take: 500,
            include: {
              asset: true,
              employee: {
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

    const licenses = await this.prisma.softwareLicense.findMany({
      where: { purchaseOrderId: po.purchaseOrderId },
      take: 200,
    });

    // Phase 06 — one query, deduplicated: records on this PO's assets, contract, or the PO itself.
    const maintenanceOr: Array<Record<string, unknown>> = [{ purchaseOrderId: po.purchaseOrderId }];
    if (assetIds.length > 0) maintenanceOr.push({ assetId: { in: assetIds } });
    if (po.contractId !== null) maintenanceOr.push({ contractId: po.contractId });
    const maintenance = await this.prisma.maintenanceRecord.findMany({
      where: { OR: maintenanceOr },
      orderBy: [{ requestDate: "desc" }, { maintenanceId: "desc" }],
      take: 200,
      include: { asset: { select: { assetId: true, assetCode: true, assetName: true } } },
    });

    const scheduleOr: Array<Record<string, unknown>> = [{ purchaseOrderId: po.purchaseOrderId }];
    if (po.contractId !== null) scheduleOr.push({ contractId: po.contractId });
    const today = todayInTimeZone();
    const maintenanceSchedules = (
      await this.prisma.maintenanceSchedule.findMany({
        where: { OR: scheduleOr },
        orderBy: { nextDueDate: "asc" },
        take: 50,
      })
    ).map((s) => ({
      ...s,
      dueState: scheduleDueState({
        status: s.status,
        nextDueDate: s.nextDueDate,
        reminderLeadDays: s.reminderLeadDays,
        asOf: today,
      }),
    }));

    const canInvoices = viewerPermissions ? canViewInvoiceFinancials(viewerPermissions) : true;
    const canBudgets = viewerPermissions ? canViewBudgetFinancials(viewerPermissions) : true;
    const canAssetFinancials = viewerPermissions ? canViewAssetPurchaseCosts(viewerPermissions) : true;

    const budgetSummaries = canBudgets ? await this.summarizeBudgets(po.purchaseOrderId, po.budgetTransactions) : null;

    const invoiceFinancials = canInvoices
      ? po.invoices.map((inv) => {
          const paidTotal = sumDecimals(inv.payments.map((p) => p.amount));
          const outstanding = toDecimal(inv.invoiceAmount).sub(paidTotal);
          return {
            invoiceId: inv.invoiceId,
            invoiceNumber: inv.invoiceNumber,
            invoiceAmount: inv.invoiceAmount,
            paymentStatus: inv.paymentStatus,
            paidTotal,
            outstanding,
            paymentCount: inv.payments.length,
          };
        })
      : [];

    const { nonAssetStockItems, invoices: _invoices, budgetTransactions: _bt, ...purchaseOrder } = po;
    const classification = classifyOrder({
      totalAmount: purchaseOrder.totalAmount,
      currency: purchaseOrder.currency,
      fxRateToUsd: purchaseOrder.fxRateToUsd,
    });
    const poForClient = {
      ...purchaseOrder,
      invoices: canInvoices ? po.invoices : [],
      totalAmount: canInvoices ? purchaseOrder.totalAmount : undefined,
      usdEquivalentAmount: canInvoices ? purchaseOrder.usdEquivalentAmount : undefined,
      classificationBasis: classification.basis,
    };

  const assetsForClient = canAssetFinancials
      ? po.assets
      : po.assets.map((a) => ({
          ...a,
          purchaseCost: null,
        }));

    return {
      purchaseOrder: { ...poForClient, assets: assetsForClient },
      nonAssetStockItems: nonAssetStockItems.map((item) => enrichNonAssetStockItem(item)),
      expiryDates: {
        contractExpiry: po.contract?.expiryDate ?? null,
        poValidUntil: po.validUntil ?? null,
        note: "PO valid_until uses entered dates; expiry reminders follow client milestone schedule (D04/D14)",
      },
      supportingDocuments: {
        purchaseOrder: poDocuments.map((d) => d.storedDocument),
        contract: contractDocuments.map((d) => d.storedDocument),
      },
      invoiceFinancials,
      movements,
      maintenance,
      maintenanceSchedules,
      softwareLicenses: licenses.map((l) => ({
        ...l,
        licenseKeyReference: undefined,
      })),
      budget: budgetSummaries,
      financeAccess: {
        invoicesVisible: canInvoices,
        budgetsVisible: canBudgets,
        assetFinancialsVisible: canAssetFinancials,
      },
      truncation: {
        movementsCap: 500,
        maintenanceCap: 200,
        licensesCap: 200,
        nonAssetStockCap: 200,
      },
    };
  }

  /**
   * Phase 06 (DEF-001) — budget view for a PO.
   * Allocation-level figures use the SAME rules as the Budget module (computeBudgetUsdMetrics over the
   * whole allocation ledger): remaining = allocated − utilized; payments never reduce it again.
   * "This PO" figures show what this order committed (posted invoices) and paid — never summed together.
   */
  private async summarizeBudgets(
    purchaseOrderId: bigint,
    poTxs: Array<{ budgetId: bigint; transactionType: string; amount: Prisma.Decimal; amountUsdReporting: Prisma.Decimal | null }>,
  ) {
    const budgetIds = [...new Set(poTxs.map((t) => t.budgetId))];
    if (budgetIds.length === 0) {
      return { allocations: [], semanticsNote: SEARCH_BUDGET_SEMANTICS };
    }
    const budgets = await this.prisma.budgetAllocation.findMany({
      where: { budgetId: { in: budgetIds } },
      include: {
        financialYear: { select: { yearName: true } },
        budgetTransactions: { select: { transactionType: true, amountUsdReporting: true } },
      },
    });
    const allocations = budgets.map((b) => {
      const metrics = computeBudgetUsdMetrics({
        allocatedAmount: b.allocatedAmount,
        currency: b.currency,
        transactions: b.budgetTransactions,
      });
      const mine = poTxs.filter((t) => t.budgetId === b.budgetId);
      const committed = mine.filter((t) => t.transactionType === BudgetTransactionType.committedInvoice);
      const paid = mine.filter((t) => t.transactionType === BudgetTransactionType.actualPayment);
      const usdSum = (rows: typeof mine) =>
        rows.some((r) => r.amountUsdReporting === null)
          ? null
          : rows.reduce((acc, r) => acc.add(toDecimal(r.amountUsdReporting ?? 0)), toDecimal(0)).toFixed(2);
      return {
        budgetId: b.budgetId,
        budgetCategory: b.budgetCategory,
        yearName: b.financialYear.yearName,
        currency: b.currency,
        allocatedAmount: b.allocatedAmount,
        allocationUtilizedUsd: metrics.utilizedUsd.toFixed(2),
        allocationActualPaidUsd: metrics.actualPaidUsd.toFixed(2),
        allocationRemainingUsd: metrics.remainingUsd?.toFixed(2) ?? null,
        utilizationPercent: metrics.utilizationPercent?.toFixed(2) ?? null,
        provisional: metrics.committedUsdProvisional || metrics.allocatedUsd === null,
        thisPoCommittedUsd: usdSum(committed),
        thisPoPaidUsd: usdSum(paid),
        purchaseOrderId,
      };
    });
    return { allocations, semanticsNote: SEARCH_BUDGET_SEMANTICS };
  }
}
