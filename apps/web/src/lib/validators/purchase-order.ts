import { z } from "zod";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

const optionalText = (max: number) => z.string().max(max).optional().or(z.literal(""));
const optionalDate = dateOnly.optional().or(z.literal(""));

/** One editable line on the create form (numbers arrive as strings from inputs). */
export const purchaseOrderDraftLineSchema = z.object({
  description: z.string().trim().min(1, "Description is required").max(512),
  lineType: z.string().min(1).max(32),
  unitOfMeasure: optionalText(32),
  quantity: z.coerce.number({ invalid_type_error: "Enter a quantity" }).positive("Quantity must be > 0"),
  unitPrice: z.coerce.number({ invalid_type_error: "Enter a unit price" }).nonnegative("Unit price cannot be negative"),
});

export const createPurchaseOrderSchema = z
  .object({
    orderType: z.enum(["PO", "LVO"]),
    poNumber: z.string().min(1, "PO number is required").max(64),
    vendorId: z.string().min(1, "Vendor is required"),
    contractId: z.string().optional().or(z.literal("")),
    poDate: dateOnly,
    currency: z.string().length(3, "Use 3-letter currency code"),
    validUntil: optionalDate,
    subject: optionalText(255),
    quotationReference: optionalText(128),
    quotationDate: optionalDate,
    deliveryContact: optionalText(255),
    deliveryLocation: optionalText(255),
    deliveryPeriod: optionalText(255),
    incoterms: optionalText(128),
    termsNotes: optionalText(8000),
    fxRateToUsd: z.string().optional().or(z.literal("")),
    fxRateDate: optionalDate,
    fxRateSource: optionalText(255),
    lines: z.array(purchaseOrderDraftLineSchema).max(200).optional(),
  })
  .superRefine((v, ctx) => {
    const rate = v.fxRateToUsd?.trim();
    if (rate) {
      const n = Number(rate);
      if (!Number.isFinite(n) || n <= 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["fxRateToUsd"], message: "Rate must be a positive number" });
      }
      if (!v.fxRateDate) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["fxRateDate"], message: "Rate date is required with a manual rate" });
      }
      if (!v.fxRateSource?.trim()) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["fxRateSource"], message: "Rate source is required with a manual rate" });
      }
    }
  });

export const updatePurchaseOrderSchema = z.object({
  poDate: dateOnly.optional(),
  currency: z.string().length(3).optional(),
  contractId: z.string().nullable().optional(),
  validUntil: dateOnly.nullable().optional().or(z.literal("")),
  subject: z.string().max(255).nullable().optional(),
  quotationReference: z.string().max(128).nullable().optional(),
  quotationDate: dateOnly.nullable().optional(),
  deliveryContact: z.string().max(255).nullable().optional(),
  deliveryLocation: z.string().max(255).nullable().optional(),
  deliveryPeriod: z.string().max(255).nullable().optional(),
  incoterms: z.string().max(128).nullable().optional(),
  termsNotes: z.string().max(8000).nullable().optional(),
  fxRateToUsd: z.number().positive().nullable().optional(),
  fxRateDate: dateOnly.nullable().optional(),
  fxRateSource: z.string().max(255).nullable().optional(),
});

export const purchaseOrderLineSchema = z.object({
  lineNumber: z.coerce.number().int().positive(),
  description: z.string().min(1).max(512),
  lineType: z.string().min(1).max(32),
  unitOfMeasure: z.string().max(32).optional(),
  quantity: z.coerce.number().positive(),
  unitPrice: z.coerce.number().nonnegative(),
});

export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;
export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;
export type PurchaseOrderLineInput = z.infer<typeof purchaseOrderLineSchema>;
