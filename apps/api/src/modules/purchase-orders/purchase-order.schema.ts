import { z } from "zod";
import { Prisma } from "@prisma/client";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Use a valid calendar date");
const currencyCode = z.string().trim().regex(/^[A-Za-z]{3}$/, "Use a three-letter currency code");
const recordId = z.union([z.string().regex(/^\d+$/), z.number().int().safe(), z.bigint()])
  .transform(BigInt).refine((id) => id > 0n && id <= 9223372036854775807n, "Invalid record ID");

function lineDecimal(scale: number, allowZero: boolean) {
  return z.union([z.string(), z.number().finite()]).transform((value) => String(value).trim())
    .refine((value) => {
      if (!/^\d+(?:\.\d+)?$/.test(value)) return false;
      const amount = new Prisma.Decimal(value);
      return (allowZero || amount.gt(0)) && amount.decimalPlaces() <= scale
        && amount.lt(new Prisma.Decimal(10).pow(18 - scale));
    }, `Use a ${allowZero ? "non-negative" : "positive"} decimal with up to ${scale} decimal places`);
}

export const purchaseOrderLineSchema = z.object({
  lineNumber: z.number().int().positive(),
  description: z.string().trim().min(1).max(512),
  lineType: z.string().trim().min(1).max(32),
  unitOfMeasure: z.string().max(32).optional(),
  quantity: lineDecimal(4, false),
  unitPrice: lineDecimal(2, true),
});

const formDetails = {
  expenseType: z.enum(["OPEX", "CAPEX"]).nullable().optional(),
  plant: z.enum(["P001", "P002"]).nullable().optional(),
  prNumber: z.string().trim().max(64).nullable().optional(),
  requisitionerId: recordId.nullable().optional(),
  approvedBy: z.string().trim().max(255).nullable().optional(),
  glAccountOrCostCenter: z.string().trim().max(128).nullable().optional(),
  orderNetwork: z.string().trim().max(128).nullable().optional(),
};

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
  currency: currencyCode,
  validUntil: dateOnly.optional(),
  lines: z.array(purchaseOrderLineSchema).max(200).optional(),
  ...headerExtras,
  ...formDetails,
}).superRefine((order, ctx) => {
  // Header-only integrations predate the form. A submitted form must include both selections.
  if (Object.keys(formDetails).some((field) => Object.hasOwn(order, field))) {
    if (!order.expenseType) ctx.addIssue({ code: "custom", path: ["expenseType"], message: "Select OPEX or CAPEX" });
    if (!order.plant) ctx.addIssue({ code: "custom", path: ["plant"], message: "Select a plant" });
  }
});

export const updatePurchaseOrderSchema = z.object({
  orderType: z.never().optional(),
  poDate: dateOnly.optional(),
  currency: currencyCode.optional(),
  vendorId: recordId.optional(),
  contractId: z.coerce.bigint().nullable().optional(),
  validUntil: dateOnly.nullable().optional(),
  ...headerExtras,
  ...formDetails,
});

export const updatePurchaseOrderLineSchema = purchaseOrderLineSchema.omit({ lineNumber: true }).partial()
  .refine((line) => Object.keys(line).length > 0, "Provide at least one line change");
