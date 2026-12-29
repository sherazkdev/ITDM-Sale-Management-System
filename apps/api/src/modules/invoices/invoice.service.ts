import { Prisma } from "@prisma/client";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { BudgetTransactionType, REPORTING_CURRENCY } from "../../shared/domain/financial-rules.js";
import { localOverBudgetWarning } from "../../shared/domain/budget-metrics.js";
import { runInTransaction } from "../../shared/db/transaction.js";
import {
  committedUsdAtPost,
  convertToUsd,
  normalizeCurrency,
  resolveExchangeRateToUsd,
} from "../../shared/money/fx-conversion.js";
import { toDecimal, sumDecimals } from "../../shared/money/decimal-math.js";
import type { AuditService } from "../../shared/audit/audit.service.js";
import { recordFinancialCorrectionAudit } from "../../shared/audit/financial-correction-audit.js";
import type { PaginationQuery } from "../../shared/http/pagination.schema.js";
import { resolveListOrderBy } from "../../shared/http/list-sort.js";
import type { Invoice, PrismaClient } from "@prisma/client";
import { invoiceAccounting, invoiceFilters, invoiceOrderRelations, invoiceTotals, invoiceWorkflowStatus } from "./invoice-record.js";
import type { CreateInvoice, UpdateInvoice } from "./invoice.schema.js";

export const InvoicePaymentStatus = {
  unpaid: "UNPAID",
  partial: "PARTIAL",
  paid: "PAID",
} as const;

function derivePaymentStatus(invoiceAmount: Prisma.Decimal, paidTotal: Prisma.Decimal): string {
  if (paidTotal.lessThanOrEqualTo(0)) {
    return InvoicePaymentStatus.unpaid;
  }
  if (paidTotal.lessThan(invoiceAmount)) {
    return InvoicePaymentStatus.partial;
  }
  return InvoicePaymentStatus.paid;
}

function dateOnlyFromPost(postedAt: Date): Date {
  return new Date(`${postedAt.toISOString().slice(0, 10)}T00:00:00.000Z`);
}

type InvoiceAudit = { actorUserId?: bigint; requestId?: string };

async function lockInvoice(tx: Prisma.TransactionClient, invoiceId: bigint) {
  const locked = await tx.$queryRaw<Invoice[]>`SELECT invoice_id FROM invoices WHERE invoice_id = ${invoiceId} FOR UPDATE`;
  if (!locked.length) throw new AppError(ErrorCodes.NOT_FOUND, "Invoice not found", 404);
  return tx.invoice.findUniqueOrThrow({ where: { invoiceId } });
}

function protectedDraft(invoice: Pick<Invoice, "postedAt" | "budgetId" | "paymentDate" | "paymentStatus">, paymentCount: number, budgetCount: number) {
  if (invoice.postedAt) return "Posted invoices are view-only";
  if (invoice.paymentDate || invoice.paymentStatus !== InvoicePaymentStatus.unpaid || paymentCount) return "Invoice has settlement history";
  if (invoice.budgetId !== null || budgetCount) return "Invoice has a budget allocation or financial transactions";
  return null;
}

async function requireDraft(tx: Prisma.TransactionClient, invoice: Invoice) {
  const [payments, budgetTransactions] = await Promise.all([
    tx.invoicePayment.count({ where: { invoiceId: invoice.invoiceId } }),
    tx.budgetTransaction.count({ where: { invoiceId: invoice.invoiceId } }),
  ]);
  const reason = protectedDraft(invoice, payments, budgetTransactions);
  if (reason) throw new AppError(ErrorCodes.CONFLICT, reason, 409);
}

async function resolveOrderReference(tx: Prisma.TransactionClient, input: Pick<CreateInvoice,
  "purchaseOrderId" | "serviceOrderNumber" | "currency" | "contractId"
>) {
  const purchaseOrderId = input.purchaseOrderId ?? null;
  const serviceOrderNumber = input.serviceOrderNumber ?? null;
  if ((purchaseOrderId === null) === (serviceOrderNumber === null)) {
    throw new AppError(ErrorCodes.VALIDATION_ERROR, "Select one linked PO/LVO or enter one external SO number", 422);
  }
  if (purchaseOrderId === null) {
    if (!input.currency || input.contractId != null) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, "External SO invoices require their invoice currency", 422);
    }
    return { purchaseOrderId, serviceOrderNumber, currency: normalizeCurrency(input.currency) };
  }
  const [po] = await tx.$queryRaw<{ currency: string; contract_id: bigint | null }[]>`
    SELECT currency, contract_id FROM purchase_orders WHERE purchase_order_id = ${purchaseOrderId} FOR SHARE
  `;
  if (!po) throw new AppError(ErrorCodes.VALIDATION_ERROR, "Purchase order not found", 422);
  if (input.contractId !== undefined && input.contractId !== po.contract_id) {
    throw new AppError(ErrorCodes.VALIDATION_ERROR, "Contract must match the contract linked to the selected purchase order", 422);
  }
  const currency = normalizeCurrency(po.currency);
  if (input.currency && normalizeCurrency(input.currency) !== currency) {
    throw new AppError(ErrorCodes.VALIDATION_ERROR, "Invoice currency must match its linked order", 422);
  }
  return { purchaseOrderId, serviceOrderNumber, currency };
}

export class InvoiceService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  async create(
    input: CreateInvoice,
    auditContext: InvoiceAudit,
  ) {
    try {
      return await runInTransaction(this.prisma, async (tx) => {
        const { purchaseOrderId, serviceOrderNumber, currency, contractId, invoiceDate, invoiceAmount, ...details } = input;
        const order = await resolveOrderReference(tx, { purchaseOrderId, serviceOrderNumber, currency, contractId });
        const invoice = await tx.invoice.create({
          data: {
            ...details,
            ...order,
            invoiceDate: new Date(invoiceDate),
            invoiceAmount: toDecimal(invoiceAmount),
            paymentStatus: InvoicePaymentStatus.unpaid,
          },
        });
        await this.audit.record({
          ...auditContext, action: "invoice.create", targetType: "invoice",
          targetId: String(invoice.invoiceId), result: "success",
        }, tx);
        return invoice;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError(ErrorCodes.CONFLICT, "Invoice number already exists", 409);
      }
      throw err;
    }
  }

  update(invoiceId: bigint, input: UpdateInvoice, context: InvoiceAudit) {
    return runInTransaction(this.prisma, async (tx) => {
      const invoice = await lockInvoice(tx, invoiceId);
      await requireDraft(tx, invoice);
      const { purchaseOrderId, serviceOrderNumber, currency, ...details } = input;
      const referenceChanged = purchaseOrderId !== undefined || serviceOrderNumber !== undefined;
      const reference = referenceChanged ? await resolveOrderReference(tx, {
        purchaseOrderId: purchaseOrderId === undefined && !serviceOrderNumber ? invoice.purchaseOrderId : purchaseOrderId,
        serviceOrderNumber: serviceOrderNumber === undefined && !purchaseOrderId ? invoice.serviceOrderNumber : serviceOrderNumber,
        currency: currency ?? (purchaseOrderId ? undefined : invoice.currency),
      }) : undefined;
      if (reference && reference.currency !== normalizeCurrency(invoice.currency)) {
        throw new AppError(ErrorCodes.CONFLICT, "The new order reference must use the existing invoice currency", 409);
      }
      if (!referenceChanged && currency !== undefined) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "Currency must be supplied with an order reference", 422);
      }
      const updated = await tx.invoice.update({ where: { invoiceId }, data: { ...details, ...reference } });
      await this.audit.record({
        ...context, action: "invoice.update", targetType: "invoice", targetId: String(invoiceId), result: "success",
        metadata: { fields: Object.keys(input) },
      }, tx);
      return updated;
    });
  }

  async delete(invoiceId: bigint, context: InvoiceAudit) {
    try {
      return await runInTransaction(this.prisma, async (tx) => {
        const invoice = await lockInvoice(tx, invoiceId);
        await requireDraft(tx, invoice);
        const attachments = await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM document_links WHERE owner_type = 'invoice'
          AND ltrim(owner_id, '0') = ${invoiceId.toString()} LIMIT 1
        `;
        if (attachments.length) throw new AppError(ErrorCodes.CONFLICT, "Invoice has linked documents", 409);
        await tx.invoice.delete({ where: { invoiceId } });
        await this.audit.record({
          ...context, action: "invoice.delete", targetType: "invoice", targetId: String(invoiceId), result: "success",
          metadata: { invoiceNumber: invoice.invoiceNumber },
        }, tx);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new AppError(ErrorCodes.CONFLICT, "Invoice has linked financial records", 409);
      }
      throw error;
    }
  }

  async postInvoice(
    invoiceId: bigint,
    input: { budgetId: bigint; commitmentExchangeRateToUsd?: number },
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    return runInTransaction(this.prisma, async (tx) => {
      await tx.$queryRaw`SELECT invoice_id FROM invoices WHERE invoice_id = ${invoiceId} FOR UPDATE`;
      const invoice = await tx.invoice.findUnique({
        where: { invoiceId },
        include: { purchaseOrder: true },
      });
      if (!invoice) {
        throw new AppError(ErrorCodes.NOT_FOUND, "Invoice not found", 404);
      }
      if (invoice.postedAt) {
        throw new AppError(ErrorCodes.CONFLICT, "Invoice already posted", 409);
      }
      await requireDraft(tx, invoice);
      await tx.$queryRaw`SELECT budget_id FROM budget_allocations WHERE budget_id = ${input.budgetId} FOR NO KEY UPDATE`;
      const budget = await tx.budgetAllocation.findUnique({ where: { budgetId: input.budgetId } });
      if (!budget) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "Budget allocation not found", 422);
      }

      const postedAt = new Date();
      const { commitmentAmountUsd, rate } = committedUsdAtPost({
        invoiceAmount: toDecimal(invoice.invoiceAmount),
        currency: invoice.currency,
        commitmentExchangeRateToUsd: input.commitmentExchangeRateToUsd,
      });

      const updated = await tx.invoice.update({
        where: { invoiceId },
        data: {
          postedAt,
          budgetId: input.budgetId,
          commitmentExchangeRateToUsd: rate,
          commitmentAmountUsd,
        },
      });

      await tx.budgetTransaction.create({
        data: {
          budget: { connect: { budgetId: input.budgetId } },
          ...(invoice.purchaseOrderId !== null && { purchaseOrder: { connect: { purchaseOrderId: invoice.purchaseOrderId } } }),
          invoice: { connect: { invoiceId } },
          transactionType: BudgetTransactionType.committedInvoice,
          amount: toDecimal(invoice.invoiceAmount),
          currency: invoice.currency,
          amountUsdReporting: commitmentAmountUsd,
          exchangeRateToUsd: rate,
          transactionDate: dateOnlyFromPost(postedAt),
          remarks: "Committed on invoice post (client Wave 2)",
        },
      });

      // Phase 04 — over-limit checks are REPORTED (warnings), not blocked: the client has not
      // approved an override workflow. Posted totals only; drafts never count.
      const warnings: string[] = [];
      const committed = await tx.budgetTransaction.aggregate({
        where: { budgetId: input.budgetId, transactionType: BudgetTransactionType.committedInvoice },
        _sum: { amountUsdReporting: true },
      });
      const allocatedUsd = budget.currency.toUpperCase() === REPORTING_CURRENCY ? budget.allocatedAmount : null;
      const budgetWarning = localOverBudgetWarning(allocatedUsd, toDecimal(committed._sum.amountUsdReporting ?? 0));
      if (budgetWarning) warnings.push(budgetWarning);
      if (invoice.purchaseOrder) {
        const postedOnPo = await tx.invoice.aggregate({
          where: { purchaseOrderId: invoice.purchaseOrder.purchaseOrderId, currency: invoice.currency, postedAt: { not: null } },
          _sum: { invoiceAmount: true },
        });
        const poTotal = invoice.purchaseOrder.totalAmount;
        const poPosted = toDecimal(postedOnPo._sum.invoiceAmount ?? 0);
        if (normalizeCurrency(invoice.purchaseOrder.currency) === normalizeCurrency(invoice.currency) &&
            poTotal.greaterThan(0) && poPosted.greaterThan(poTotal)) {
          warnings.push(
            `Posted invoices on PO ${invoice.purchaseOrder.poNumber} (${poPosted.toFixed(2)} ${invoice.currency}) exceed the PO total (${poTotal.toFixed(2)}).`,
          );
        }
      }
      if (invoice.purchaseOrder?.contractId) {
        const contract = await tx.contract.findUnique({
          where: { contractId: invoice.purchaseOrder.contractId },
        });
        if (
          contract?.contractValue &&
          contract.currency &&
          contract.currency.toUpperCase() === invoice.currency.toUpperCase()
        ) {
          const postedOnContract = await tx.invoice.aggregate({
            where: {
              postedAt: { not: null },
              currency: invoice.currency,
              purchaseOrder: { contractId: contract.contractId },
            },
            _sum: { invoiceAmount: true },
          });
          const contractPosted = toDecimal(postedOnContract._sum.invoiceAmount ?? 0);
          if (contractPosted.greaterThan(toDecimal(contract.contractValue))) {
            warnings.push(
              `Posted invoices on contract ${contract.contractNumber} (${contractPosted.toFixed(2)}) exceed the contract value (${toDecimal(contract.contractValue).toFixed(2)}).`,
            );
          }
        }
      }

      // Written on the transaction client: a rolled-back post never leaves a "success" audit row.
      await tx.auditLog.create({
        data: {
          actorUserId: auditContext.actorUserId,
          action: "invoice.post",
          targetType: "invoice",
          targetId: String(invoiceId),
          result: "success",
          requestId: auditContext.requestId,
          metadata: {
            budgetId: String(input.budgetId),
            commitmentAmountUsd: commitmentAmountUsd?.toString() ?? null,
            warnings,
          },
        },
      });

      return { ...updated, warnings };
    });
  }

  async getById(invoiceId: bigint) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { invoiceId },
      include: {
        purchaseOrder: {
          include: {
            vendor: true,
            ...invoiceOrderRelations,
          },
        },
        payments: true,
        _count: { select: { budgetTransactions: true } },
      },
    });
    if (!invoice) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Invoice not found", 404);
    }
    const totals = invoiceTotals(invoice, invoice.payments);
    const { _count, ...record } = invoice;
    return {
      ...record,
      accounting: invoiceAccounting(invoice),
      invoiceStatus: invoiceWorkflowStatus(invoice.onHold, totals),
      draftRestriction: protectedDraft(invoice, invoice.payments.length, _count.budgetTransactions),
    };
  }

  async getBalance(invoiceId: bigint) {
    const invoice = await this.getById(invoiceId);
    const totals = invoiceTotals(invoice, invoice.payments);
    const paidTotalUsd = sumDecimals(invoice.payments.map((p) => p.amountUsd));
    return {
      invoiceId: invoice.invoiceId,
      currency: invoice.currency,
      reportingCurrency: REPORTING_CURRENCY,
      invoiceAmount: invoice.invoiceAmount,
      ...totals,
      paidTotalUsd,
      paymentStatus: invoice.paymentStatus,
      postedAt: invoice.postedAt,
      commitmentAmountUsd: invoice.commitmentAmountUsd,
    };
  }

  async recordPayment(
    invoiceId: bigint,
    input: {
      amount: number | string;
      paidAt?: string;
      referenceNumber?: string;
      idempotencyKey: string;
      notes?: string;
      exchangeRateToUsd?: number;
      budgetId?: bigint;
    },
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    const existing = await this.prisma.invoicePayment.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      if (existing.invoiceId !== invoiceId) {
        throw new AppError(
          ErrorCodes.CONFLICT,
          "Idempotency key already used for a different invoice",
          409,
        );
      }
      return this.getBalance(invoiceId);
    }

    return runInTransaction(this.prisma, async (tx) => {
      await tx.$queryRaw`SELECT invoice_id FROM invoices WHERE invoice_id = ${invoiceId} FOR UPDATE`;
      const invoice = await tx.invoice.findUnique({
        where: { invoiceId },
        include: { payments: true },
      });
      if (!invoice) {
        throw new AppError(ErrorCodes.NOT_FOUND, "Invoice not found", 404);
      }
      if (!invoice.postedAt) {
        throw new AppError(
          ErrorCodes.CONFLICT,
          "Invoice must be posted before recording payments",
          409,
        );
      }

      // Concurrent retries for the same invoice serialize on its row lock.
      if (invoice.payments.some((payment) => payment.idempotencyKey === input.idempotencyKey)) {
        return {
          invoiceId, currency: invoice.currency, reportingCurrency: REPORTING_CURRENCY,
          invoiceAmount: invoice.invoiceAmount, ...invoiceTotals(invoice, invoice.payments),
          paidTotalUsd: sumDecimals(invoice.payments.map((payment) => payment.amountUsd)),
          paymentStatus: invoice.paymentStatus, postedAt: invoice.postedAt,
          commitmentAmountUsd: invoice.commitmentAmountUsd,
        };
      }
      const { paidTotal } = invoiceTotals(invoice, invoice.payments);
      if (paidTotal === null) throw new AppError(ErrorCodes.CONFLICT, "Invoice payment currencies require reconciliation", 409);
      const paymentAmount = toDecimal(input.amount);
      const newTotal = paidTotal.add(paymentAmount);
      if (newTotal.greaterThan(toDecimal(invoice.invoiceAmount))) {
        throw new AppError(ErrorCodes.CONFLICT, "Payment would exceed invoice amount", 409);
      }

      const rate = resolveExchangeRateToUsd(invoice.currency, input.exchangeRateToUsd);
      const amountUsd = convertToUsd(paymentAmount, rate);
      const paidAt = input.paidAt ? new Date(input.paidAt) : new Date();
      const budgetId = input.budgetId ?? invoice.budgetId;
      if (!budgetId) {
        throw new AppError(
          ErrorCodes.VALIDATION_ERROR,
          "budgetId required when invoice has no budget allocation",
          422,
        );
      }

      const payment = await tx.invoicePayment.create({
        data: {
          invoiceId,
          amount: paymentAmount,
          currency: invoice.currency,
          exchangeRateToUsd: rate,
          amountUsd,
          paidAt,
          referenceNumber: input.referenceNumber,
          idempotencyKey: input.idempotencyKey,
          notes: input.notes,
          budgetId,
        },
      });

      await tx.budgetTransaction.create({
        data: {
          budget: { connect: { budgetId } },
          ...(invoice.purchaseOrderId !== null && { purchaseOrder: { connect: { purchaseOrderId: invoice.purchaseOrderId } } }),
          invoice: { connect: { invoiceId } },
          invoicePayment: { connect: { invoicePaymentId: payment.invoicePaymentId } },
          transactionType: BudgetTransactionType.actualPayment,
          amount: paymentAmount,
          currency: invoice.currency,
          amountUsdReporting: amountUsd,
          exchangeRateToUsd: rate,
          transactionDate: dateOnlyFromPost(paidAt),
          remarks: "Actual paid expenditure (client Wave 2)",
        },
      });

      const status = derivePaymentStatus(toDecimal(invoice.invoiceAmount), newTotal);
      await tx.invoice.update({
        where: { invoiceId },
        data: {
          paymentStatus: status,
          paymentDate: status === InvoicePaymentStatus.paid ? paidAt : invoice.paymentDate,
        },
      });

      await this.audit.record({
        actorUserId: auditContext.actorUserId,
        action: "invoice.record_payment",
        targetType: "invoice",
        targetId: String(invoiceId),
        result: "success",
        requestId: auditContext.requestId,
        metadata: {
          idempotencyKey: input.idempotencyKey,
          amountUsd: amountUsd.toString(),
          exchangeRateToUsd: rate.toString(),
        },
      });

      const paidTotalUsd = sumDecimals([
        ...invoice.payments.map((p) => p.amountUsd),
        amountUsd,
      ]);

      return {
        invoiceId: invoice.invoiceId,
        currency: invoice.currency,
        reportingCurrency: REPORTING_CURRENCY,
        invoiceAmount: invoice.invoiceAmount,
        totalValue: invoice.invoiceAmount,
        paidTotal: newTotal,
        paidTotalUsd,
        outstanding: toDecimal(invoice.invoiceAmount).sub(newTotal),
        paymentStatus: status,
        postedAt: invoice.postedAt,
        commitmentAmountUsd: invoice.commitmentAmountUsd,
      };
    });
  }

  async listByPurchaseOrder(purchaseOrderId: bigint) {
    return this.prisma.invoice.findMany({
      where: { purchaseOrderId },
      orderBy: { invoiceDate: "desc" },
    });
  }

  async listPayments(invoiceId: bigint) {
    const invoice = await this.prisma.invoice.findUnique({ where: { invoiceId } });
    if (!invoice) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Invoice not found", 404);
    }
    return this.prisma.invoicePayment.findMany({
      where: { invoiceId },
      orderBy: { paidAt: "asc" },
    });
  }

  async correctDraftInvoice(
    invoiceId: bigint,
    input: { correctionReason: string; invoiceNumber?: string; invoiceDate?: string; invoiceAmount?: number | string },
    auditContext: InvoiceAudit,
  ) {
    try {
      return await runInTransaction(this.prisma, async (tx) => {
        const invoice = await lockInvoice(tx, invoiceId);
        if (invoice.postedAt) {
          throw new AppError(ErrorCodes.POLICY_NOT_APPROVED, "Posted invoices cannot be corrected — reversal policy not approved", 403);
        }
        await requireDraft(tx, invoice);
        const before = {
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoice.invoiceDate.toISOString().slice(0, 10),
          invoiceAmount: invoice.invoiceAmount.toString(),
        };
        const data = {
          invoiceNumber: input.invoiceNumber?.trim(),
          invoiceDate: input.invoiceDate ? new Date(input.invoiceDate) : undefined,
          invoiceAmount: input.invoiceAmount === undefined ? undefined : toDecimal(input.invoiceAmount),
        };
        const after = {
          invoiceNumber: data.invoiceNumber ?? before.invoiceNumber,
          invoiceDate: input.invoiceDate ?? before.invoiceDate,
          invoiceAmount: data.invoiceAmount?.toString() ?? before.invoiceAmount,
        };
        const changedFields = (Object.keys(before) as (keyof typeof before)[]).filter((key) => before[key] !== after[key]);
        if (!changedFields.length) throw new AppError(ErrorCodes.VALIDATION_ERROR, "No changes to apply", 422);
        const updated = await tx.invoice.update({ where: { invoiceId }, data });
        await recordFinancialCorrectionAudit(this.audit, {
          ...auditContext, result: "success",
          payload: {
            entityType: "invoice", recordId: String(invoiceId), correctionReason: input.correctionReason,
            actionType: "draft_invoice_correction", before, after, changedFields,
            relatedIds: { purchaseOrderId: invoice.purchaseOrderId?.toString() ?? null },
          },
        }, tx);
        return updated;
      });
    } catch (error) {
      if (error instanceof AppError && error.code === ErrorCodes.POLICY_NOT_APPROVED) {
        await recordFinancialCorrectionAudit(this.audit, {
          ...auditContext, result: "failure",
          errorMessage: "Posted invoices cannot be corrected without client reversal policy",
          payload: {
            entityType: "invoice", recordId: String(invoiceId), correctionReason: input.correctionReason,
            actionType: "draft_invoice_correction", before: {}, after: {}, changedFields: [],
          },
        });
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new AppError(ErrorCodes.CONFLICT, "Invoice number already exists", 409);
      }
      throw error;
    }
  }

  async list(
    query: PaginationQuery,
    filters: { search?: string; paymentStatus?: string } = {},
  ) {
    const where = invoiceFilters(filters.search, filters.paymentStatus);
    const [items, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: resolveListOrderBy(
          ["invoiceNumber", "invoiceDate", "paymentStatus", "invoiceId"],
          query,
          { invoiceId: "desc" },
        ),
        include: {
          purchaseOrder: { include: invoiceOrderRelations },
          payments: { select: { amount: true, currency: true } },
          _count: { select: { budgetTransactions: true } },
        },
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return { items: items.map(({ payments, _count, ...row }) => ({
      ...row, accounting: invoiceAccounting(row),
      invoiceStatus: invoiceWorkflowStatus(row.onHold, invoiceTotals(row, payments)),
      draftRestriction: protectedDraft(row, payments.length, _count.budgetTransactions),
    })), total };
  }
}
