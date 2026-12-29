import { z } from "zod";

const dateOnly = z.string().date().refine((date) => !date.startsWith("0000"), "Enter a valid invoice date");
export const positiveMoney = z.union([z.string().trim(), z.number().finite()]).refine(
  (value) => /^\d{1,16}(\.\d{1,2})?$/.test(String(value)) && Number(value) > 0 &&
    (typeof value === "string" || Number.isSafeInteger(Math.round(value * 100))),
  "Enter a positive amount with up to two decimal places",
);
const orderId = z.union([z.string(), z.number().int().safe()]).refine(
  (value) => /^[1-9]\d{0,18}$/.test(String(value)) && BigInt(value) <= 9223372036854775807n,
  "Invalid order ID",
).transform((value) => BigInt(value));
const optionalText = (max: number) => z.string().trim().max(max).transform((value) => value || null).nullable().optional();

const invoiceDetails = z.object({
  plant: z.enum(["P001", "P002"]).nullable().optional(),
  accountAssignmentCategory: optionalText(128),
  glAccountOrCostCenter: optionalText(128),
  orderNetwork: optionalText(128),
  remarks: optionalText(4000),
  onHold: z.boolean().optional(),
});

const orderReference = {
  purchaseOrderId: orderId.nullable().optional(),
  serviceOrderNumber: optionalText(64),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).optional(),
};

export const listInvoicesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z
    .string()
    .trim()
    .max(128)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  paymentStatus: z
    .enum(["UNPAID", "PARTIAL", "PAID", ""])
    .optional()
    .transform((v) => (v ? v : undefined)),
  sortBy: z.string().max(64).optional(),
  sortDir: z.enum(["asc", "desc"]).optional().default("desc"),
});

export const createInvoiceSchema = invoiceDetails.extend({
  ...orderReference,
  invoiceNumber: z.string().trim().min(1).max(64),
  invoiceDate: dateOnly,
  invoiceAmount: positiveMoney,
  /**
   * Phase 04 — the contract is DERIVED from the PO (read-only in the UI). When a client sends it,
   * it must equal the PO's contract; a mismatch is rejected instead of silently re-linking.
   */
  contractId: orderId.nullable().optional(),
});

export const updateInvoiceSchema = invoiceDetails.extend(orderReference).strict();
export type CreateInvoice = z.output<typeof createInvoiceSchema>;
export type UpdateInvoice = z.output<typeof updateInvoiceSchema>;

export const postInvoiceSchema = z.object({
  budgetId: z.coerce.bigint(),
  commitmentExchangeRateToUsd: z.coerce.number().positive().optional(),
});

export const recordPaymentSchema = z.object({
  amount: positiveMoney,
  paidAt: z.string().datetime().optional(),
  referenceNumber: z.string().max(64).optional(),
  idempotencyKey: z.string().min(1).max(128),
  notes: z.string().max(4000).optional(),
  exchangeRateToUsd: z.coerce.number().positive().optional(),
  budgetId: z.coerce.bigint().optional(),
});
