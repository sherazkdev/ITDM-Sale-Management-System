import { z } from "zod";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !value.startsWith("0000") && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date");

const contractFields = z.object({
  contractNumber: z.string().trim().min(1, "Contract number is required").max(64),
  vendorId: z.string().min(1, "Vendor is required"),
  startDate: dateOnly,
  expiryDate: dateOnly,
  contractValue: z.string().trim().regex(/^\d{1,16}(\.\d{1,2})?$/, "Enter a non-negative amount with up to two decimals")
    .or(z.literal("")).nullish(),
  renewalStatus: z.string().max(64).optional().or(z.literal("")),
  /** Phase 04 — currency of the contract value; only invoices in this currency reduce "remaining". */
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/, "Use 3-letter currency code")
    .optional()
    .or(z.literal("")),
  plant: z.enum(["P001", "P002"]).or(z.literal("")).optional(),
  budgetHead: z.string().trim().max(128).optional(),
  accountAssignmentCategory: z.string().trim().max(128).optional(),
  departmentId: z.string().regex(/^\d+$/).or(z.literal("")).optional(),
  endUserId: z.string().regex(/^\d+$/).or(z.literal("")).optional(),
});

function checkDates(value: { startDate?: string; expiryDate?: string }, ctx: z.RefinementCtx) {
  if (value.startDate && value.expiryDate && value.expiryDate < value.startDate) {
    ctx.addIssue({ code: "custom", path: ["expiryDate"], message: "Expiry date cannot be before contract date" });
  }
}

export const createContractSchema = contractFields.superRefine(checkDates);
export const updateContractSchema = contractFields.omit({ contractNumber: true }).partial().superRefine(checkDates);

export type CreateContractInput = z.infer<typeof createContractSchema>;
export type UpdateContractInput = z.infer<typeof updateContractSchema>;
