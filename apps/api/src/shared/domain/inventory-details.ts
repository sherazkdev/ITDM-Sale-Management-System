import { Prisma } from "@prisma/client";
import { z } from "zod";

export const inventoryItemType = z.enum(["Software", "Hardware"]);

export const inventoryDate = z.string()
  .regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, "Use YYYY-MM-DD")
  .refine((value) => {
    const date = new Date(value + "T00:00:00.000Z");
    return !value.startsWith("0000") && !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value;
  }, "Enter a valid calendar date");

export const inventoryDetailsFields = {
  subcategory: z.string().trim().min(1).max(128).nullish(),
  make: z.string().trim().max(128).nullish(),
  model: z.string().trim().max(128).nullish(),
  purchaseDate: inventoryDate.nullish(),
  purchaseCost: z.preprocess(
    (value) => typeof value === "number" ? String(value) : value,
    z.string().regex(/^\d{1,16}(\.\d{1,2})?$/, "Enter a non-negative price with up to two decimal places").nullish(),
  ),
} as const;

const inventoryDetailsSchema = z.object(inventoryDetailsFields);
export type InventoryDetailsInput = z.infer<typeof inventoryDetailsSchema>;

export function inventoryDetailsData({
  make, model, purchaseDate, purchaseCost,
}: InventoryDetailsInput) {
  return {
    make: make === undefined ? undefined : make || null,
    model: model === undefined ? undefined : model || null,
    purchaseDate: purchaseDate ? new Date(purchaseDate + "T00:00:00.000Z") : purchaseDate,
    purchaseCost: purchaseCost == null ? purchaseCost : new Prisma.Decimal(purchaseCost),
  };
}

export async function inventorySubcategory(
  client: Pick<Prisma.TransactionClient, "assetCategory">,
  categoryName: string,
) {
  const existing = await client.assetCategory.findFirst({
    where: { categoryName: { equals: categoryName, mode: "insensitive" } },
    orderBy: { categoryId: "asc" },
    select: { categoryId: true },
  });
  return existing ?? client.assetCategory.upsert({
    where: { categoryName },
    create: { categoryName },
    update: {},
    select: { categoryId: true },
  });
}
