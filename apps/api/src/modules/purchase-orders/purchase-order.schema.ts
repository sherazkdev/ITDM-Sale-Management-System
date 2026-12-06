import { z } from "zod";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const purchaseOrderLineSchema = z.object({
  lineNumber: z.number().int().positive(),
  description: z.string().min(1).max(512),
  lineType: z.string().min(1).max(32),
  unitOfMeasure: z.string().max(32).optional(),
  quantity: z.coerce.number().positive(),
  unitPrice: z.coerce.number().nonnegative(),
});

/** Phase 03 — order-document header fields (PO 3000005215 / LVO 3000005590 layouts). */
const headerExtras = {
  subject: z.string().max(255).nullable().optional(),
  quotationReference: z.string().max(128).nullable().optional(),
  quotationDate: dateOnly.nullable().optional(),
  deliveryContact: z.string().max(255).nullable().optional(),
  deliveryLocation: z.string().max(255).nullable().optional(),
  deliveryPeriod: z.string().max(255).nullable().optional(),
  incoterms: z.string().max(128).nullable().optional(),
  termsNotes: z.string().max(8000).nullable().optional(),
  /** Manual FX: 1 unit of PO currency = fxRateToUsd USD. Never fetched automatically. */
  fxRateToUsd: z.coerce.number().positive().nullable().optional(),
  fxRateDate: dateOnly.nullable().optional(),
  fxRateSource: z.string().max(255).nullable().optional(),
};

export const createPurchaseOrderSchema = z.object({
  orderType: z.enum(["PO", "LVO"]),
  poNumber: z.string().trim().min(1).max(64),
  vendorId: z.coerce.bigint(),
  contractId: z.coerce.bigint().optional(),
  poDate: dateOnly,
  currency: z.string().length(3),
  validUntil: dateOnly.optional(),
  lines: z.array(purchaseOrderLineSchema).max(200).optional(),
  ...headerExtras,
});

export const updatePurchaseOrderSchema = z.object({
  orderType: z.never().optional(),
  poDate: dateOnly.optional(),
  currency: z.string().length(3).optional(),
  contractId: z.coerce.bigint().nullable().optional(),
  validUntil: dateOnly.nullable().optional(),
  ...headerExtras,
});

export const updatePurchaseOrderLineSchema = purchaseOrderLineSchema.partial().omit({ lineNumber: true });
