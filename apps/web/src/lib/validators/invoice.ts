import { z } from "zod";

const dateOnly = z.string().date("Enter a valid date").refine((date) => !date.startsWith("0000"));
const money = z.union([z.string().trim(), z.number().finite()]).refine(
  (amount) => /^\d{1,16}(\.\d{1,2})?$/.test(String(amount)) && Number(amount) > 0 &&
    (typeof amount === "string" || Number.isSafeInteger(Math.round(amount * 100))),
  "Enter a positive amount with up to two decimal places",
);

const invoiceDetails = z.object({
  purchaseOrderId: z.string().optional(),
  serviceOrderNumber: z.string().trim().max(64).nullable().optional(),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Enter the three-letter invoice currency").optional(),
  plant: z.enum(["P001", "P002"]).nullable().optional(),
  accountAssignmentCategory: z.string().trim().max(128).nullable().optional(),
  glAccountOrCostCenter: z.string().trim().max(128).nullable().optional(),
  orderNetwork: z.string().trim().max(128).nullable().optional(),
  onHold: z.boolean().optional(),
  remarks: z.string().trim().max(4000).nullable().optional(),
});

export const createInvoiceSchema = invoiceDetails.extend({
  invoiceNumber: z.string().trim().min(1, "Invoice number is required").max(64),
  invoiceDate: dateOnly,
  invoiceAmount: money,
}).refine((input) => Boolean(input.purchaseOrderId) !== Boolean(input.serviceOrderNumber),
  "Select one linked PO/LVO or enter one external SO Number")
  .refine((input) => !input.serviceOrderNumber || input.currency, "Enter the SO invoice currency");

export const recordPaymentSchema = z.object({
  amount: money,
  paidAt: z.string().optional().or(z.literal("")),
  referenceNumber: z.string().max(64).optional().or(z.literal("")),
  notes: z.string().max(4000).optional().or(z.literal("")),
  exchangeRateToUsd: z.coerce.number().positive().optional(),
});

export const postInvoiceSchema = z.object({
  budgetId: z.string().min(1, "Budget allocation is required"),
  commitmentExchangeRateToUsd: z.coerce.number().positive().optional(),
});

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type PostInvoiceInput = z.infer<typeof postInvoiceSchema>;

export const correctDraftInvoiceSchema = z
  .object({
    correctionReason: z.string().trim().min(3, "Correction reason is required").max(2000),
    invoiceNumber: z.string().min(1).max(64).optional().or(z.literal("")),
    invoiceDate: dateOnly.optional().or(z.literal("")),
    invoiceAmount: money.optional(),
  })
  .refine(
    (v) =>
      Boolean(v.invoiceNumber?.trim()) ||
      Boolean(v.invoiceDate?.trim()) ||
      v.invoiceAmount !== undefined,
    { message: "Provide at least one field to correct" },
  );

export type CorrectDraftInvoiceInput = z.infer<typeof correctDraftInvoiceSchema>;
