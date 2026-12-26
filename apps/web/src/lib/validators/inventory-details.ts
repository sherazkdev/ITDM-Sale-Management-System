import { z } from "zod";

export const inventoryItemType = z.enum(["Software", "Hardware"]).or(z.literal("")).optional();

const date = z.string().refine((value) => {
  if (value === "") return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Enter a valid YYYY-MM-DD date").optional();

export const inventoryMetadataFields = {
  subcategory: z.string().trim().max(128).optional(),
  make: z.string().trim().max(128).optional(),
  model: z.string().trim().max(128).optional(),
  purchaseDate: date,
  purchaseCost: z.union([z.string(), z.number()]).refine(
    (value) => value === "" || /^\d{1,16}(\.\d{1,2})?$/.test(String(value)),
    "Enter a non-negative price with up to two decimal places",
  ).optional(),
};
