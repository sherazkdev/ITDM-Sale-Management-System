import { z } from "zod";

const movementLineSchema = z.object({
  assetId: z.coerce.bigint(),
  conditionNotes: z.string().max(4000).optional(),
});

export const issueAssetsSchema = z.object({
  employeeId: z.coerce.bigint(),
  receivingDepartment: z.string().max(128).optional(),
  referenceNumber: z.string().max(64).optional(),
  location: z.string().trim().max(255).optional(),
  occurredAt: z.string().datetime().optional(),
  idempotencyKey: z.string().min(1).max(128).optional(),
  assets: z.array(movementLineSchema).min(1),
});

const correctionText = (max: number) => z.string().trim().max(max).transform((value) => value || null).nullable();
export const updateAssetFormSchema = z.object({
  location: correctionText(255).optional(),
  referenceNumber: correctionText(64).optional(),
  receivingDepartment: z.string().trim().min(1).max(128).optional(),
  conditions: z.array(z.object({
    assetId: z.string().regex(/^[1-9]\d{0,18}$/).transform(BigInt),
    conditionNotes: correctionText(4000),
  }).strict()).min(1).optional(),
}).strict().refine((input) => Object.keys(input).length > 0, "Enter at least one correction");
export type UpdateAssetForm = z.output<typeof updateAssetFormSchema>;

export const returnAssetsSchema = z.object({
  employeeId: z.coerce.bigint(),
  referenceNumber: z.string().max(64).optional(),
  location: z.string().trim().max(255).optional(),
  occurredAt: z.string().datetime().optional(),
  idempotencyKey: z.string().min(1).max(128).optional(),
  assets: z.array(movementLineSchema).min(1),
});
