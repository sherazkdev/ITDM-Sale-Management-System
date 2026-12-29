import { z } from "zod";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

function decimalInput(integerDigits: number, scale: number) {
  const pattern = new RegExp(`^\\d{1,${integerDigits}}(?:\\.\\d{1,${scale}})?$`);
  return z.union([z.string().trim(), z.number().finite().max(Number.MAX_SAFE_INTEGER / 10 ** scale)]).refine((value) => {
    const amount = String(value);
    return pattern.test(amount) && /[1-9]/.test(amount);
  }, `Enter a positive value with up to ${scale} decimal places`);
}

const allocationAmount = decimalInput(16, 2);
const displayRate = decimalInput(10, 8);
const budgetDetails = {
  budgetHead: z.string().trim().min(1).max(128).nullish(),
  allocateFor: z.string().trim().min(1).max(255).nullish(),
  pkrPerUsd: displayRate.nullish(),
  plnPerUsd: displayRate.nullish(),
};

export const createFinancialYearSchema = z.object({
  yearName: z.string().min(1, "Year name is required").max(32),
  startDate: dateOnly,
  endDate: dateOnly,
  status: z.string().min(1, "Status is required").max(64),
});

export const createBudgetAllocationSchema = z.object({
  financialYearId: z.string().min(1, "Financial year is required"),
  budgetCategory: z.string().min(1, "Category is required").max(128),
  allocatedAmount: allocationAmount,
  currency: z.string().length(3, "Use a 3-letter currency code"),
  ...budgetDetails,
});

export const appendLedgerEntrySchema = z.object({
  correctionReason: z.string().trim().min(3, "Correction reason is required").max(2000),
  budgetId: z.string().min(1, "Budget allocation is required"),
  transactionType: z.string().min(1, "Transaction type is required").max(64),
  amount: z.coerce.number().positive("Amount must be positive"),
  transactionDate: dateOnly,
  purchaseOrderId: z.string().optional().or(z.literal("")),
  invoiceId: z.string().optional().or(z.literal("")),
  remarks: z.string().max(4000).optional().or(z.literal("")),
});

export type CreateFinancialYearInput = z.infer<typeof createFinancialYearSchema>;
export type CreateBudgetAllocationInput = z.infer<typeof createBudgetAllocationSchema>;
export type AppendLedgerEntryInput = z.infer<typeof appendLedgerEntrySchema>;

export const correctBudgetAllocationSchema = z
  .object({
    correctionReason: z.string().trim().min(3, "Correction reason is required").max(2000),
    budgetCategory: z.string().min(1).max(128).optional().or(z.literal("")),
    allocatedAmount: allocationAmount.optional(),
    ...budgetDetails,
  })
  .refine(({ correctionReason: _reason, ...fields }) => Object.values(fields).some((value) => value !== undefined && value !== ""), {
    message: "Provide at least one field to correct",
  });

export type CorrectBudgetAllocationInput = z.infer<typeof correctBudgetAllocationSchema>;
