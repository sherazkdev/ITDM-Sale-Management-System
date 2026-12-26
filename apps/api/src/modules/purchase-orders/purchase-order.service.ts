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
import { normalizeCurrency } from "../../shared/money/fx-conversion.js";

export type PurchaseOrderLineInput = {
  lineNumber: number;
  description: string;
  lineType: string;
  unitOfMeasure?: string;
  quantity: string | number;
  unitPrice: string | number;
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
  expenseType?: "OPEX" | "CAPEX" | null;
  plant?: "P001" | "P002" | null;
  prNumber?: string | null;
  requisitionerId?: bigint | null;
  approvedBy?: string | null;
  glAccountOrCostCenter?: string | null;
  orderNetwork?: string | null;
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
    "prNumber",
    "approvedBy",
    "glAccountOrCostCenter",
    "orderNetwork",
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
  if (input.expenseType !== undefined) data.expenseType = input.expenseType;
  if (input.plant !== undefined) data.plant = input.plant;
  if (input.requisitionerId !== undefined) {
    data.requisitioner = input.requisitionerId === null
      ? { disconnect: true }
      : { connect: { employeeId: input.requisitionerId } };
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

function checkedTotal(amount: Prisma.Decimal) {
  if (amount.toDecimalPlaces(2).gte("10000000000000000")) {
    throw new AppError(ErrorCodes.VALIDATION_ERROR, "Order or line total exceeds the supported amount", 422);
  }
  return amount;
}

export class PurchaseOrderService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly repository: PurchaseOrderRepository,
    private readonly audit: AuditService,
  ) {}

  private async assertVendorContractMatch(tx: Prisma.TransactionClient, vendorId: bigint, contractId?: bigint | null) {
    if (!contractId) {
      return;
    }
    const contract = await tx.contract.findUnique({ where: { contractId } });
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

  /** Recomputes the header total and reporting USD equivalent from saved lines. */
  private async recomputeHeaderTotal(tx: Prisma.TransactionClient, purchaseOrderId: bigint) {
    const agg = await this.repository.sumLineSubtotals(tx, purchaseOrderId);
    const total = checkedTotal(agg._sum.lineSubtotal ?? new Prisma.Decimal(0));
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
        usdEquivalentAmount: classification.usdEquivalentAmount && checkedTotal(classification.usdEquivalentAmount),
      },
    });
    return total;
  }

  private async assertRequisitioner(tx: Prisma.TransactionClient, employeeId?: bigint | null) {
    if (employeeId === undefined || employeeId === null) return;
    const active = await tx.$queryRaw`SELECT 1 FROM employees WHERE employee_id = ${employeeId} AND is_active FOR SHARE`;
    if (!(active as unknown[]).length) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, "Select an active requisitioner", 422);
    }
  }

  private async lockOrder(tx: Prisma.TransactionClient, purchaseOrderId: bigint) {
    const locked = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM purchase_orders WHERE purchase_order_id = ${purchaseOrderId} FOR UPDATE
    `;
    if (!locked.length) throw new AppError(ErrorCodes.NOT_FOUND, "Purchase order not found", 404);
    return tx.purchaseOrder.findUniqueOrThrow({ where: { purchaseOrderId } });
  }

  private async assertUnused(tx: Prisma.TransactionClient, purchaseOrderId: bigint, operation: string) {
    // Lock lines too: a fixed asset may reference a line without linking the header.
    await tx.$queryRaw`
      SELECT 1 FROM purchase_order_lines WHERE purchase_order_id = ${purchaseOrderId} FOR UPDATE
    `;
    const where = { purchaseOrderId };
    const [invoices, budget, assets, stock, licences, maintenance, schedules, documents] = await Promise.all([
      tx.invoice.count({ where }),
      tx.budgetTransaction.count({ where }),
      tx.asset.count({ where: { OR: [where, { purchaseOrderLine: where }] } }),
      tx.nonAssetStockItem.count({ where }),
      tx.softwareLicense.count({ where }),
      tx.maintenanceRecord.count({ where }),
      tx.maintenanceSchedule.count({ where }),
      tx.$queryRaw<unknown[]>`
        SELECT 1 FROM document_links
        WHERE owner_type = 'purchase_order' AND ltrim(owner_id, '0') = ${String(purchaseOrderId)}
        LIMIT 1
      `,
    ]);
    const linked = [
      invoices && "invoices", budget && "budget transactions", assets && "fixed assets",
      stock && "consumable stock", licences && "software licences",
      (maintenance || schedules) && "maintenance", documents.length && "documents",
    ].filter(Boolean);
    if (linked.length) {
      throw new AppError(ErrorCodes.CONFLICT, `Cannot ${operation} an order linked to ${linked.join(", ")}`, 409);
    }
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
        await this.assertVendorContractMatch(tx, input.vendorId, input.contractId);
        await this.assertRequisitioner(tx, input.requisitionerId);
        const header = await tx.purchaseOrder.create({
          data: {
            orderType: input.orderType,
            poNumber: input.poNumber.trim(),
            vendor: { connect: { vendorId: input.vendorId } },
            contract: input.contractId ? { connect: { contractId: input.contractId } } : undefined,
            poDate: parseDateOnly(input.poDate),
            validUntil: input.validUntil ? parseDateOnly(input.validUntil) : undefined,
            totalAmount: new Prisma.Decimal(0),
            currency: normalizeCurrency(input.currency),
            // Stored value kept for compatibility: means "recorded in ITDMS; approved externally in SAP".
            status: PurchaseOrderStatus.approved,
            ...headerExtrasData({ ...input, requisitionerId: input.requisitionerId ?? undefined }),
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
              lineSubtotal: checkedTotal(lineSubtotal(line.quantity, line.unitPrice)),
            },
          });
        }
        await this.recomputeHeaderTotal(tx, header.purchaseOrderId);
        await this.audit.record({
          actorUserId: auditContext.actorUserId,
          action: "purchase_order.create",
          targetType: "purchase_order",
          targetId: String(header.purchaseOrderId),
          result: "success",
          requestId: auditContext.requestId,
          metadata: {
            approval: "external (SAP/manual) — no in-app approval",
            lineCount: input.lines?.length ?? 0,
            orderType: header.orderType,
          },
        }, tx);
        return header;
      });
      return this.getById(created.purchaseOrderId);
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
      vendorId?: bigint;
      contractId?: bigint | null;
      validUntil?: string | null;
    } & PurchaseOrderHeaderExtras,
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    assertFxDocumented(input);
    await runInTransaction(this.prisma, async (tx) => {
      const po = await this.lockOrder(tx, purchaseOrderId);
      if (!isPoComposable(po.status)) {
        throw new AppError(ErrorCodes.CONFLICT, "Only composable purchase orders can be edited", 409);
      }
      const currency = input.currency === undefined ? undefined : normalizeCurrency(input.currency);
      const currencyChanged = currency !== undefined && currency !== po.currency;
      const fxChanged = (input.fxRateToUsd !== undefined &&
        (input.fxRateToUsd === null ? po.fxRateToUsd !== null : !po.fxRateToUsd?.eq(input.fxRateToUsd)))
        || (input.fxRateDate !== undefined && optionalDate(input.fxRateDate)?.getTime() !== po.fxRateDate?.getTime())
        || (input.fxRateSource !== undefined && optionalText(input.fxRateSource) !== po.fxRateSource);
      const protectedChange = currencyChanged || fxChanged
        || (input.vendorId !== undefined && input.vendorId !== po.vendorId)
        || (input.contractId !== undefined && input.contractId !== po.contractId)
        || (input.poDate !== undefined && input.poDate !== po.poDate.toISOString().slice(0, 10))
        || (input.expenseType !== undefined && input.expenseType !== po.expenseType)
        || (input.plant !== undefined && input.plant !== po.plant)
        || (input.glAccountOrCostCenter !== undefined && optionalText(input.glAccountOrCostCenter) !== po.glAccountOrCostCenter)
        || (input.orderNetwork !== undefined && optionalText(input.orderNetwork) !== po.orderNetwork);
      if (protectedChange) await this.assertUnused(tx, purchaseOrderId, "change accounting or financial details on");
      if (input.requisitionerId !== po.requisitionerId) await this.assertRequisitioner(tx, input.requisitionerId);
      if (input.vendorId !== undefined || input.contractId !== undefined) {
        await this.assertVendorContractMatch(tx, input.vendorId ?? po.vendorId,
          input.contractId === undefined ? po.contractId : input.contractId);
      }
      const fx = currencyChanged && (input.fxRateToUsd == null || currency === "USD")
        ? { fxRateToUsd: null, fxRateDate: null, fxRateSource: null }
        : {};
      await tx.purchaseOrder.update({
        where: { purchaseOrderId },
        data: {
          ...(input.poDate ? { poDate: parseDateOnly(input.poDate) } : {}),
          ...(currency !== undefined ? { currency } : {}),
          ...(input.validUntil !== undefined ? { validUntil: optionalDate(input.validUntil) } : {}),
          ...(input.vendorId !== undefined ? { vendor: { connect: { vendorId: input.vendorId } } } : {}),
          ...(input.contractId === null ? { contract: { disconnect: true } }
            : input.contractId !== undefined ? { contract: { connect: { contractId: input.contractId } } } : {}),
          ...headerExtrasData({ ...input, ...fx }),
        },
      });
      if (currencyChanged || fxChanged) await this.recomputeHeaderTotal(tx, purchaseOrderId);
      await this.audit.record({
        ...auditContext, action: "purchase_order.update_draft", targetType: "purchase_order",
        targetId: String(purchaseOrderId), result: "success",
      }, tx);
    });
    return this.getById(purchaseOrderId);
  }

  async addLine(
    purchaseOrderId: bigint,
    line: PurchaseOrderLineInput,
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    await runInTransaction(this.prisma, async (tx) => {
      const po = await this.lockOrder(tx, purchaseOrderId);
      if (!isPoComposable(po.status)) {
        throw new AppError(ErrorCodes.CONFLICT, "Only composable purchase orders accept new lines", 409);
      }
      await this.assertUnused(tx, purchaseOrderId, "add lines to");
      const duplicate = await tx.purchaseOrderLine.findUnique({
        where: { purchaseOrderId_lineNumber: { purchaseOrderId, lineNumber: line.lineNumber } },
      });
      if (duplicate) throw new AppError(ErrorCodes.CONFLICT, "Line number already exists", 409);
      const subtotal = checkedTotal(lineSubtotal(line.quantity, line.unitPrice));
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
      }, tx);
    });
    return this.getById(purchaseOrderId);
  }

  async updateLine(
    purchaseOrderId: bigint,
    purchaseOrderLineId: bigint,
    input: Partial<Omit<PurchaseOrderLineInput, "lineNumber">>,
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    await runInTransaction(this.prisma, async (tx) => {
      const line = await this.requireEditableLine(tx, purchaseOrderId, purchaseOrderLineId, "edit lines on");
      const quantity = input.quantity === undefined ? line.quantity : toDecimal(input.quantity);
      const unitPrice = input.unitPrice === undefined ? line.unitPrice : toDecimal(input.unitPrice);
      await tx.purchaseOrderLine.update({
        where: { purchaseOrderLineId },
        data: {
          description: input.description, lineType: input.lineType,
          unitOfMeasure: optionalText(input.unitOfMeasure),
          quantity, unitPrice, lineSubtotal: checkedTotal(lineSubtotal(quantity, unitPrice)),
        },
      });
      await this.recomputeHeaderTotal(tx, purchaseOrderId);
      await this.audit.record({
        ...auditContext, action: "purchase_order.update_line", targetType: "purchase_order",
        targetId: String(purchaseOrderId), result: "success", metadata: { lineNumber: line.lineNumber },
      }, tx);
    });
    return this.getById(purchaseOrderId);
  }

  private async requireEditableLine(
    tx: Prisma.TransactionClient, purchaseOrderId: bigint, purchaseOrderLineId: bigint, operation: string,
  ) {
    const po = await this.lockOrder(tx, purchaseOrderId);
    if (!isPoComposable(po.status)) {
      throw new AppError(ErrorCodes.CONFLICT, "Only composable purchase orders can change lines", 409);
    }
    const line = await tx.purchaseOrderLine.findUnique({ where: { purchaseOrderLineId } });
    if (!line || line.purchaseOrderId !== purchaseOrderId) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Purchase order line not found", 404);
    }
    await this.assertUnused(tx, purchaseOrderId, operation);
    return line;
  }

  async removeLine(
    purchaseOrderId: bigint,
    purchaseOrderLineId: bigint,
    auditContext: { actorUserId?: bigint; requestId?: string },
  ) {
    await runInTransaction(this.prisma, async (tx) => {
      const line = await this.requireEditableLine(tx, purchaseOrderId, purchaseOrderLineId, "remove lines from");
      await tx.purchaseOrderLine.delete({ where: { purchaseOrderLineId } });
      await this.recomputeHeaderTotal(tx, purchaseOrderId);
      await this.audit.record({
        actorUserId: auditContext.actorUserId,
        action: "purchase_order.remove_line",
        targetType: "purchase_order",
        targetId: String(purchaseOrderId),
        result: "success",
        requestId: auditContext.requestId,
      }, tx);
    });
    return this.getById(purchaseOrderId);
  }

  async deleteOrder(purchaseOrderId: bigint, auditContext: { actorUserId?: bigint; requestId?: string }) {
    try {
      await runInTransaction(this.prisma, async (tx) => {
        const po = await this.lockOrder(tx, purchaseOrderId);
        if (!isPoComposable(po.status) || (po.orderType !== "PO" && po.orderType !== "LVO")) {
          throw new AppError(ErrorCodes.CONFLICT, "Only editable PO or LVO records can be deleted", 409);
        }
        await this.assertUnused(tx, purchaseOrderId, "delete");
        if (po.documentPath?.trim()) {
          throw new AppError(ErrorCodes.CONFLICT, "Cannot delete an order with a recorded document path", 409);
        }
        await tx.purchaseOrderLine.deleteMany({ where: { purchaseOrderId } });
        await tx.purchaseOrder.delete({ where: { purchaseOrderId } });
        await this.audit.record({
          ...auditContext, action: "purchase_order.delete", targetType: "purchase_order",
          targetId: String(purchaseOrderId), result: "success",
          metadata: { poNumber: po.poNumber, orderType: po.orderType },
        }, tx);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new AppError(ErrorCodes.CONFLICT, "Cannot delete an order with dependent records", 409);
      }
      throw error;
    }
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
