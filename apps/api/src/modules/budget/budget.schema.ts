import { z } from "zod";
import { Prisma } from "@prisma/client";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const createFinancialYearSchema = z.object({
  yearName: z.string().min(1).max(32),
  startDate: dateOnly,
  endDate: dateOnly,
  status: z.string().min(1).max(64),
});

function positiveDecimal(scale: number, integerDigits: number) {
  const pattern = new RegExp(`^\\d{1,${integerDigits}}(?:\\.\\d{1,${scale}})?$`);
  return z.union([z.string(), z.number().finite().max(Number.MAX_SAFE_INTEGER / 10 ** scale)])
    .transform((value) => String(value).trim())
    .refine((value) => pattern.test(value) && new Prisma.Decimal(value).gt(0), {
      message: `Enter a positive decimal with up to ${scale} decimal places`,
    });
}

export const allocationAmount = positiveDecimal(2, 16);
export const allocationDetails = {
  budgetHead: z.string().trim().min(1).max(128).nullish(),
  allocateFor: z.string().trim().min(1).max(255).nullish(),
  pkrPerUsd: positiveDecimal(8, 10).nullish(),
  plnPerUsd: positiveDecimal(8, 10).nullish(),
};

export const createBudgetAllocationSchema = z.object({
  financialYearId: z.coerce.bigint(),
  budgetCategory: z.string().min(1).max(128),
  allocatedAmount: allocationAmount,
  currency: z.string().length(3),
  ...allocationDetails,
});

export const appendLedgerEntrySchema = z.object({
  correctionReason: z.string().trim().min(3).max(2000),
  budgetId: z.coerce.bigint(),
  transactionType: z.string().min(1).max(64),
  amount: z.coerce.number().positive(),
  transactionDate: dateOnly,
  purchaseOrderId: z.coerce.bigint().optional(),
  invoiceId: z.coerce.bigint().optional(),
  remarks: z.string().max(4000).optional(),
});
