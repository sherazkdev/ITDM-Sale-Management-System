import { z } from "zod";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

const optionalText = (max: number) => z.string().max(max).optional().or(z.literal(""));
const optionalDate = dateOnly.optional().or(z.literal(""));
const currencyCode = z.string().trim().regex(/^[A-Za-z]{3}$/, "Use a three-letter currency code");
const orderFormDetails = {
  expenseType: z.enum(["OPEX", "CAPEX"]).nullable().optional(),
  plant: z.enum(["P001", "P002"]).nullable().optional(),
  prNumber: z.string().trim().max(64).nullable().optional(),
  requisitionerId: z.string().regex(/^\d+$/).nullable().optional(),
  approvedBy: z.string().trim().max(255).nullable().optional(),
  glAccountOrCostCenter: z.string().trim().max(128).nullable().optional(),
  orderNetwork: z.string().trim().max(128).nullable().optional(),
};

function lineDecimal(scale: number, allowZero: boolean) {
  return z.union([z.string().trim(), z.number().finite()]).refine((value) => {
    const [whole, fraction = ""] = String(value).split(".");
    return /^\d+(?:\.\d+)?$/.test(String(value)) && (allowZero || /[1-9]/.test(String(value)))
      && whole!.replace(/^0+/, "").length <= 18 - scale && fraction.replace(/0+$/, "").length <= scale;
  }, `Use a ${allowZero ? "non-negative" : "positive"} decimal with up to ${scale} decimal places`);
}

/** One editable line on the create form (numbers arrive as strings from inputs). */
export const purchaseOrderDraftLineSchema = z.object({
  description: z.string().trim().min(1, "Description is required").max(512),
  lineType: z.string().min(1).max(32),
  unitOfMeasure: optionalText(32),
  quantity: lineDecimal(4, false),
  unitPrice: lineDecimal(2, true),
});

export const createPurchaseOrderSchema = z
  .object({
    orderType: z.enum(["PO", "LVO"]),
    poNumber: z.string().min(1, "PO number is required").max(64),
    vendorId: z.string().min(1, "Vendor is required"),
    contractId: z.string().optional().or(z.literal("")),
    poDate: dateOnly,
    currency: currencyCode,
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
    ...orderFormDetails,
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
  currency: currencyCode.optional(),
  vendorId: z.string().regex(/^\d+$/).optional(),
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
  ...orderFormDetails,
});

export const purchaseOrderLineSchema = purchaseOrderDraftLineSchema.extend({
  lineNumber: z.coerce.number().int().positive(),
});

export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;
export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;
export type PurchaseOrderLineInput = z.infer<typeof purchaseOrderLineSchema>;
