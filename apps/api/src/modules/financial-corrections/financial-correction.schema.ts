import { z } from "zod";
import { allocationAmount, allocationDetails } from "../budget/budget.schema.js";

import { positiveMoney } from "../invoices/invoice.schema.js";

const dateOnly = z.string().date().refine((date) => !date.startsWith("0000"));

const correctionReasonSchema = z
  .string()
  .trim()
  .min(3, "Correction reason is required")
  .max(2000, "Reason is too long");

export const correctDraftInvoiceSchema = z
  .object({
    correctionReason: correctionReasonSchema,
    invoiceNumber: z.string().trim().min(1).max(64).optional(),
    invoiceDate: dateOnly.optional(),
    invoiceAmount: positiveMoney.optional(),
  })
  .refine((v) => v.invoiceNumber || v.invoiceDate || v.invoiceAmount !== undefined, {
    message: "Provide at least one field to correct",
  });

export const correctBudgetAllocationSchema = z
  .object({
    correctionReason: correctionReasonSchema,
    budgetCategory: z.string().min(1).max(128).optional(),
    allocatedAmount: allocationAmount.optional(),
    ...allocationDetails,
  })
  .refine(({ correctionReason: _reason, ...fields }) => Object.values(fields).some((value) => value !== undefined), {
    message: "Provide at least one field to correct",
  });
