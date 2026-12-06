import { Prisma } from "@prisma/client";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { PurchaseOrderStatus, isPoComposable } from "../../shared/domain/purchase-order-status.js";
import { lineSubtotal, toDecimal } from "../../shared/money/decimal-math.js";
import { runInTransaction } from "../../shared/db/transaction.js";
import type { AuditService } from "../../shared/audit/audit.service.js";
import type { PaginationQuery } from "../../shared/http/pagination.schema.js";
import type { PrismaClient } from "@prisma/client";
import type { PurchaseOrderRepository } from "./purchase-order.repository.js";
import { classifyOrder } from "../../shared/domain/po-classification.js";

export type PurchaseOrderLineInput = {
  lineNumber: number;
  description: string;
  lineType: string;
  unitOfMeasure?: string;
  quantity: number;
  unitPrice: number;
};

export type PurchaseOrderHeaderExtras = {
  subject?: string | null;
  quotationReference?: string | null;
  quotationDate?: string | null;
  deliveryContact?: string | null;
  deliveryLocation?: string | null;
  deliveryPeriod?: string | null;
  incoterms?: string | null;
  termsNotes?: string | null;
  fxRateToUsd?: number | null;
  fxRateDate?: string | null;
  fxRateSource?: string | null;
};

function optionalDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return parseDateOnly(value);
}

function optionalText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  return value?.trim() || null;
}

function headerExtrasData(input: PurchaseOrderHeaderExtras) {
  const data: Record<string, unknown> = {};
  const texts = [
    "subject",
    "quotationReference",
    "deliveryContact",
    "deliveryLocation",
    "deliveryPeriod",
    "incoterms",
    "termsNotes",
    "fxRateSource",
  ] as const;
  for (const key of texts) {
    const v = optionalText(input[key]);
    if (v !== undefined) data[key] = v;
  }
  const qd = optionalDate(input.quotationDate);
  if (qd !== undefined) data.quotationDate = qd;
  const fd = optionalDate(input.fxRateDate);
  if (fd !== undefined) data.fxRateDate = fd;
  if (input.fxRateToUsd !== undefined) {
    data.fxRateToUsd = input.fxRateToUsd === null ? null : toDecimal(input.fxRateToUsd);
  }
  return data;
}

/** A manual FX rate must carry its date and source so classification is auditable. */
function assertFxDocumented(input: PurchaseOrderHeaderExtras) {
  if (input.fxRateToUsd !== undefined && input.fxRateToUsd !== null) {
    if (!(input.fxRateToUsd > 0)) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, "Manual FX rate must be greater than zero", 422);
    }
    if (!input.fxRateDate || !input.fxRateSource?.trim()) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR,
        "A manual FX rate requires its rate date and source (e.g. SBP interbank rate reference)",
        422,
      );
    }
  }
}

function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export class PurchaseOrderService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly repository: PurchaseOrderRepository,
    private readonly audit: AuditService,
  ) {}

  private async assertVendorContractMatch(vendorId: bigint, contractId?: bigint | null) {
    if (!contractId) {
      return;
    }
    const contract = await this.prisma.contract.findUnique({ where: { contractId } });
    if (!contract) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, "Contract not found", 422);
    }
    if (contract.vendorId !== vendorId) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR,
        "Purchase order vendor must match linked contract vendor",
        422,
      );
    }
  }

  /** Recomputes the header total from saved lines and re-derives LVO/PO classification. */
  private async recomputeHeaderTotal(tx: Prisma.TransactionClient, purchaseOrderId: bigint) {
    const agg = await this.repository.sumLineSubtotals(tx, purchaseOrderId);
    const total = agg._sum.lineSubtotal ?? new Prisma.Decimal(0);
    const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { purchaseOrderId } });
    const classification = classifyOrder({
      totalAmount: total,
      currency: po.currency,
      fxRateToUsd: po.fxRateToUsd,
    });
    await tx.purchaseOrder.update({
      where: { purchaseOrderId },
      data: {
        totalAmount: total,
        // Preserve the explicit or historical type when amounts/FX change.
        usdEquivalentAmount: classification.usdEquivalentAmount,
      },
    });
    return total;
  }

  private async postedInvoiceCount(tx: Prisma.TransactionClient | PrismaClient, purchaseOrderId: bigint) {
    return tx.invoice.count({ where: { purchaseOrderId, postedAt: { not: null } } });
  }

  async createDraft(
    input: {
      orderType: "PO" | "LVO";
      poNumber: string;
      vendorId: bigint;
      contractId?: bigint;
      poDate: string;
      currency: string;
      validUntil?: string;
      lines?: PurchaseOrderLineInput[];
    } & PurchaseOrderHeaderExtras,
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    if (input.orderType !== "PO" && input.orderType !== "LVO") {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, "Select Purchase Order or Low Value Order", 422);
    }
    await this.assertVendorContractMatch(input.vendorId, input.contractId);
    assertFxDocumented(input);
    const lineNumbers = new Set<number>();
    for (const line of input.lines ?? []) {
      if (lineNumbers.has(line.lineNumber)) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, `Duplicate line number ${line.lineNumber}`, 422);
      }
      lineNumbers.add(line.lineNumber);
    }
    try {
      // Header + lines + classification in ONE transaction, so the order is never classified from a $0 header.
      const created = await runInTransaction(this.prisma, async (tx) => {
        const header = await tx.purchaseOrder.create({
          data: {
            orderType: input.orderType,
            poNumber: input.poNumber.trim(),
            vendor: { connect: { vendorId: input.vendorId } },
            contract: input.contractId ? { connect: { contractId: input.contractId } } : undefined,
            poDate: parseDateOnly(input.poDate),
            validUntil: input.validUntil ? parseDateOnly(input.validUntil) : undefined,
            totalAmount: new Prisma.Decimal(0),
            currency: input.currency.toUpperCase(),
            // Stored value kept for compatibility: means "recorded in ITDMS; approved externally in SAP".
            status: PurchaseOrderStatus.approved,
            ...headerExtrasData(input),
          },
        });
        for (const line of input.lines ?? []) {
          await tx.purchaseOrderLine.create({
            data: {
              purchaseOrderId: header.purchaseOrderId,
              lineNumber: line.lineNumber,
              description: line.description,
              lineType: line.lineType,
              unitOfMeasure: line.unitOfMeasure?.trim() || null,
              quantity: toDecimal(line.quantity),
              unitPrice: toDecimal(line.unitPrice),
              lineSubtotal: lineSubtotal(line.quantity, line.unitPrice),
            },
          });
        }
        await this.recomputeHeaderTotal(tx, header.purchaseOrderId);
        return header;
      });
      const po = await this.getById(created.purchaseOrderId);
      await this.audit.record({
        actorUserId: auditContext.actorUserId,
        action: "purchase_order.create",
        targetType: "purchase_order",
        targetId: String(po.purchaseOrderId),
        result: "success",
        requestId: auditContext.requestId,
        metadata: {
          approval: "external (SAP/manual) — no in-app approval",
          lineCount: po.lines.length,
          orderType: po.orderType,
        },
      });
      return po;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError(ErrorCodes.CONFLICT, "PO number already exists", 409);
      }
      throw err;
    }
  }

  async getById(purchaseOrderId: bigint) {
    const po = await this.repository.findById(purchaseOrderId);
    if (!po) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Purchase order not found", 404);
    }
    return po;
  }

  getByNumber(poNumber: string) {
    return this.repository.findByNumber(poNumber.trim());
  }

  async updateDraftHeader(
    purchaseOrderId: bigint,
    input: {
      poDate?: string;
      currency?: string;
      contractId?: bigint | null;
      validUntil?: string | null;
    } & PurchaseOrderHeaderExtras,
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    const po = await this.getById(purchaseOrderId);
    if (!isPoComposable(po.status)) {
      throw new AppError(ErrorCodes.CONFLICT, "Only composable purchase orders can be edited", 409);
    }
    assertFxDocumented(input);
    if (input.currency && input.currency.toUpperCase() !== po.currency) {
      const invoices = await this.prisma.invoice.count({ where: { purchaseOrderId } });
      if (invoices > 0) {
        throw new AppError(
          ErrorCodes.CONFLICT,
          "Currency cannot change after invoices exist for this purchase order",
          409,
        );
      }
    }
    const vendorId = po.vendorId;
    if (input.contractId !== undefined) {
      await this.assertVendorContractMatch(vendorId, input.contractId ?? undefined);
    }
    const updated = await this.repository.updateHeader(purchaseOrderId, {
      ...(input.poDate ? { poDate: parseDateOnly(input.poDate) } : {}),
      ...(input.currency ? { currency: input.currency.toUpperCase() } : {}),
      ...(input.validUntil === null
        ? { validUntil: null }
        : input.validUntil
          ? { validUntil: parseDateOnly(input.validUntil) }
          : {}),
      ...(input.contractId === null
        ? { contract: { disconnect: true } }
        : input.contractId
          ? { contract: { connect: { contractId: input.contractId } } }
          : {}),
      ...headerExtrasData(input),
    });
    if (input.currency !== undefined || input.fxRateToUsd !== undefined) {
      await runInTransaction(this.prisma, (tx) => this.recomputeHeaderTotal(tx, purchaseOrderId));
    }
    await this.audit.record({
      actorUserId: auditContext.actorUserId,
      action: "purchase_order.update_draft",
      targetType: "purchase_order",
      targetId: String(purchaseOrderId),
      result: "success",
      requestId: auditContext.requestId,
    });
    void updated;
    return this.getById(purchaseOrderId);
  }

  async addLine(
    purchaseOrderId: bigint,
    line: PurchaseOrderLineInput,
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    await runInTransaction(this.prisma, async (tx) => {
      const po = await tx.purchaseOrder.findUnique({ where: { purchaseOrderId } });
      if (!po) {
        throw new AppError(ErrorCodes.NOT_FOUND, "Purchase order not found", 404);
      }
      if (!isPoComposable(po.status)) {
        throw new AppError(ErrorCodes.CONFLICT, "Only composable purchase orders accept new lines", 409);
      }
      const subtotal = lineSubtotal(line.quantity, line.unitPrice);
      await tx.purchaseOrderLine.create({
        data: {
          purchaseOrderId,
          lineNumber: line.lineNumber,
          description: line.description,
          lineType: line.lineType,
          unitOfMeasure: line.unitOfMeasure?.trim() || null,
          quantity: toDecimal(line.quantity),
          unitPrice: toDecimal(line.unitPrice),
          lineSubtotal: subtotal,
        },
      });
      await this.recomputeHeaderTotal(tx, purchaseOrderId);
      await this.audit.record({
        actorUserId: auditContext.actorUserId,
        action: "purchase_order.add_line",
        targetType: "purchase_order",
        targetId: String(purchaseOrderId),
        result: "success",
        requestId: auditContext.requestId,
        metadata: { lineNumber: line.lineNumber },
      });
    });
    return this.getById(purchaseOrderId);
  }

  async removeLine(
    purchaseOrderId: bigint,
    purchaseOrderLineId: bigint,
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    await runInTransaction(this.prisma, async (tx) => {
      const po = await tx.purchaseOrder.findUnique({ where: { purchaseOrderId } });
      if (!po || !isPoComposable(po.status)) {
        throw new AppError(ErrorCodes.CONFLICT, "Line can only be removed on composable PO", 409);
      }
      const line = await tx.purchaseOrderLine.findUnique({ where: { purchaseOrderLineId } });
      if (!line || line.purchaseOrderId !== purchaseOrderId) {
        throw new AppError(ErrorCodes.NOT_FOUND, "Purchase order line not found", 404);
      }
      if ((await this.postedInvoiceCount(tx, purchaseOrderId)) > 0) {
        throw new AppError(
          ErrorCodes.CONFLICT,
          "Lines cannot be removed after an invoice has been posted against this purchase order",
          409,
        );
      }
      const linkedAssets = await tx.asset.count({ where: { purchaseOrderLineId } });
      if (linkedAssets > 0) {
        throw new AppError(
          ErrorCodes.CONFLICT,
          `Line is referenced by ${linkedAssets} asset(s) and cannot be removed`,
          409,
        );
      }
      await tx.purchaseOrderLine.delete({ where: { purchaseOrderLineId } });
      await this.recomputeHeaderTotal(tx, purchaseOrderId);
      await this.audit.record({
        actorUserId: auditContext.actorUserId,
        action: "purchase_order.remove_line",
        targetType: "purchase_order",
        targetId: String(purchaseOrderId),
        result: "success",
        requestId: auditContext.requestId,
      });
    });
    return this.getById(purchaseOrderId);
  }

  assertWorkflowEndpointBlocked(): never {
    throw new AppError(
      ErrorCodes.POLICY_NOT_APPROVED,
      "PO submit/approve/cancel workflow endpoints are disabled — purchase orders are approved externally (SAP/manual) and only recorded in ITDMS; there is no in-app approval step.",
      403,
    );
  }

  list(
    query: PaginationQuery,
    filters: { vendorId?: bigint; search?: string; status?: string; orderType?: string },
  ) {
    return this.repository.list(query, filters);
  }
}
