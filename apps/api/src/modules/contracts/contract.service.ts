import { Prisma, type PrismaClient } from "@prisma/client";
import type { z } from "zod";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import type { AuditService } from "../../shared/audit/audit.service.js";
import type { PaginationQuery } from "../../shared/http/pagination.schema.js";
import { runInTransaction } from "../../shared/db/transaction.js";
import { summarizeContractFinancials } from "../../shared/domain/contract-financials.js";
import { contractTiming } from "../../shared/domain/contract-dates.js";
import type { ContractRepository } from "./contract.repository.js";
import type { createContractSchema, updateContractSchema } from "./contract.schema.js";

type CreateContract = z.infer<typeof createContractSchema>;
type UpdateContract = z.infer<typeof updateContractSchema>;
type AuditContext = { actorUserId?: bigint; requestId?: string };

function parseDateOnly(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

function withTiming<T extends { startDate: Date; expiryDate: Date }>(contract: T) {
  return { ...contract, ...contractTiming(contract.startDate, contract.expiryDate) };
}

function writeData({ startDate, expiryDate, contractValue, ...fields }: UpdateContract) {
  return {
    ...fields,
    startDate: startDate === undefined ? undefined : parseDateOnly(startDate),
    expiryDate: expiryDate === undefined ? undefined : parseDateOnly(expiryDate),
    contractValue: contractValue == null ? contractValue : new Prisma.Decimal(contractValue),
  };
}

export class ContractService {
  constructor(
    private readonly repository: ContractRepository,
    private readonly audit: AuditService,
    private readonly prisma: PrismaClient,
  ) {}

  private validateDates(startDate: Date, expiryDate: Date) {
    if (expiryDate.getTime() < startDate.getTime()) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, "Expiry date cannot be before contract date", 422);
    }
  }

  private async verifySelections(tx: Prisma.TransactionClient, input: UpdateContract) {
    if (input.departmentId != null) {
      const rows = await tx.$queryRaw<unknown[]>`SELECT 1 FROM departments WHERE department_id = ${input.departmentId} AND is_active FOR SHARE`;
      if (!rows.length) throw new AppError(ErrorCodes.VALIDATION_ERROR, "Select an active department", 422);
    }
    if (input.endUserId != null) {
      const rows = await tx.$queryRaw<unknown[]>`SELECT 1 FROM employees WHERE employee_id = ${input.endUserId} AND is_active FOR SHARE`;
      if (!rows.length) throw new AppError(ErrorCodes.VALIDATION_ERROR, "Select an active end user", 422);
    }
  }

  async create(input: CreateContract, ctx: AuditContext) {
    const startDate = parseDateOnly(input.startDate);
    const expiryDate = parseDateOnly(input.expiryDate);
    this.validateDates(startDate, expiryDate);
    try {
      const contract = await runInTransaction(this.prisma, async (tx) => {
        await this.verifySelections(tx, input);
        const row = await this.repository.create({
          ...writeData(input), contractNumber: input.contractNumber, vendorId: input.vendorId, startDate, expiryDate,
        }, tx);
        await this.audit.record({
          ...ctx, action: "contract.create", targetType: "contract", targetId: String(row.contractId), result: "success",
        }, tx);
        return row;
      });
      return withTiming(contract);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new AppError(ErrorCodes.CONFLICT, "Contract number already exists", 409);
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "A selected contract reference does not exist", 422);
      }
      throw error;
    }
  }

  async getById(id: bigint) {
    const row = await this.repository.findById(id);
    if (!row) throw new AppError(ErrorCodes.NOT_FOUND, "Contract not found", 404);
    return withTiming(row);
  }

  async update(id: bigint, input: UpdateContract, ctx: AuditContext) {
    try {
      const updated = await runInTransaction(this.prisma, async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM contracts WHERE contract_id = ${id} FOR UPDATE`;
        const before = await this.repository.findById(id, tx);
        if (!before) throw new AppError(ErrorCodes.NOT_FOUND, "Contract not found", 404);
        if (input.vendorId !== undefined && input.vendorId !== before.vendorId &&
            await this.repository.countPurchaseOrders(id, tx) > 0) {
          throw new AppError(ErrorCodes.CONFLICT, "Vendor cannot change while purchase orders are linked to this contract", 409);
        }
        const changesCurrency = input.currency !== undefined && input.currency !== before.currency;
        if (changesCurrency && input.contractValue == null) {
          throw new AppError(ErrorCodes.VALIDATION_ERROR, "Enter an explicit contract value in the new currency", 422);
        }
        const data = writeData(input);
        this.validateDates(data.startDate ?? before.startDate, data.expiryDate ?? before.expiryDate);
        await this.verifySelections(tx, {
          departmentId: input.departmentId === before.departmentId ? undefined : input.departmentId,
          endUserId: input.endUserId === before.endUserId ? undefined : input.endUserId,
        });
        const row = await this.repository.update(id, data, tx);
        const previousValue = before.contractValue?.toFixed(2) ?? null;
        const newValue = row.contractValue?.toFixed(2) ?? null;
        await this.audit.record({
          ...ctx, action: "contract.update", targetType: "contract", targetId: String(id), result: "success",
          ...(changesCurrency || previousValue !== newValue ? {
            metadata: {
              previous: { currency: before.currency, contractValue: previousValue },
              updated: { currency: row.currency, contractValue: newValue },
            },
          } : {}),
        }, tx);
        return row;
      });
      return withTiming(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "A selected contract reference does not exist", 422);
      }
      throw error;
    }
  }

  async list(query: PaginationQuery, filters: { vendorId?: bigint; expiringBefore?: string; search?: string }) {
    const result = await this.repository.list(query, {
      vendorId: filters.vendorId,
      search: filters.search,
      expiringBefore: filters.expiringBefore ? parseDateOnly(filters.expiringBefore) : undefined,
    });
    return { ...result, items: result.items.map(withTiming) };
  }

  async getFinancialSummary(contractId: bigint) {
    const contract = await this.getById(contractId);
    const invoices = await this.repository.listInvoicesForContract(contractId);
    const summary = summarizeContractFinancials({
      contractValue: contract.contractValue, contractCurrency: contract.currency, invoices,
    });
    return {
      contractId: contract.contractId, contractNumber: contract.contractNumber, ...summary,
      invoices: invoices.map((inv) => ({
        invoiceId: inv.invoiceId, invoiceNumber: inv.invoiceNumber,
        purchaseOrderId: inv.purchaseOrder?.purchaseOrderId, poNumber: inv.purchaseOrder?.poNumber,
        currency: inv.currency, invoiceAmount: inv.invoiceAmount,
        posted: inv.postedAt !== null, paymentStatus: inv.paymentStatus,
      })),
    };
  }

  listPurchaseOrders(contractId: bigint) {
    return this.repository.listPurchaseOrders(contractId);
  }
}
