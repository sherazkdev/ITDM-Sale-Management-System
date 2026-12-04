import { z } from "zod";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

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

export const createInvoiceSchema = z.object({
  invoiceNumber: z.string().min(1).max(64),
  purchaseOrderId: z.coerce.bigint(),
  invoiceDate: dateOnly,
  invoiceAmount: z.coerce.number().positive(),
  /**
   * Phase 04 — the contract is DERIVED from the PO (read-only in the UI). When a client sends it,
   * it must equal the PO's contract; a mismatch is rejected instead of silently re-linking.
   */
  contractId: z.coerce.bigint().nullable().optional(),
});

export const postInvoiceSchema = z.object({
  budgetId: z.coerce.bigint(),
  commitmentExchangeRateToUsd: z.coerce.number().positive().optional(),
});

export const recordPaymentSchema = z.object({
  amount: z.coerce.number().positive(),
  paidAt: z.string().datetime().optional(),
  referenceNumber: z.string().max(64).optional(),
  idempotencyKey: z.string().min(1).max(128),
  notes: z.string().max(4000).optional(),
  exchangeRateToUsd: z.coerce.number().positive().optional(),
  budgetId: z.coerce.bigint().optional(),
});
