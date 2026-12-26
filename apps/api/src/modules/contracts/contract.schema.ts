import { z } from "zod";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !value.startsWith("0000") && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Enter a valid calendar date");

const recordId = z.union([z.bigint(), z.string().regex(/^\d+$/), z.number().int().safe()])
  .transform(BigInt).refine((id) => id > 0n && id <= 9223372036854775807n, "Invalid record ID");

const money = z.preprocess((value) => {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER / 100) return String(value);
  return value;
}, z.string().regex(/^\d{1,16}(\.\d{1,2})?$/, "Enter a non-negative amount with up to two decimal places").nullish());

const optionalText = z.string().trim().max(128).transform((value) => value || null).nullish();

export const createContractSchema = z.object({
  contractNumber: z.string().trim().min(1).max(64),
  vendorId: recordId,
  startDate: dateOnly,
  expiryDate: dateOnly,
  contractValue: money,
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/, "Use a three-letter currency code").transform((value) => value.toUpperCase()).optional(),
  renewalStatus: z.string().max(64).optional(),
  plant: z.enum(["P001", "P002"]).nullish(),
  budgetHead: optionalText,
  accountAssignmentCategory: optionalText,
  departmentId: recordId.nullish(),
  endUserId: recordId.nullish(),
});

export const updateContractSchema = createContractSchema.partial().omit({ contractNumber: true });
