import { z } from "zod";

const departmentIdSchema = z.preprocess(
  (value) => (value === "" || value === null ? null : value),
  z.union([z.coerce.bigint().refine((value) => value > 0n), z.null()]).optional(),
);

const nullableText = (max: number) =>
  z.preprocess(
    (value) => (value === "" ? null : value),
    z.union([z.string().trim().max(max), z.null()]).optional(),
  );

const optionalProfileText = z.string().trim().transform((value) => value || null).nullish();

const emailSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.union([z.string().trim().email().max(255), z.null()]).optional(),
);

export const cnicNumberSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.union([
    z
      .string()
      .trim()
      .regex(/^[0-9 -]+$/, "CNIC must contain only digits and optional separators")
      .transform((value) => value.replace(/[ -]/g, ""))
      .refine((value) => /^\d{13}$/.test(value), "CNIC must contain exactly 13 digits"),
    z.null(),
  ]).optional(),
);

const dateOnlySchema = z
  .string()
  .regex(/^(?!0000)\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, "Enter a valid calendar date")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

export const createEmployeeSchema = z.object({
  employeeNumber: z.string().trim().min(1).max(64),
  fullName: z.string().trim().min(1).max(255),
  departmentId: departmentIdSchema,
  department: nullableText(128),
  designation: nullableText(128),
  positionPackage: z.enum(["Approved", "Not Approved"]).nullish(),
  cnicNumber: cnicNumberSchema,
  officialPhone: nullableText(64),
  officialEmail: emailSchema,
  personalPhone: nullableText(64),
  personalEmail: emailSchema,
  joiningDate: z.union([dateOnlySchema, z.null()]).optional(),
  dateOfBirth: dateOnlySchema.nullish(),
  gender: optionalProfileText,
  address: optionalProfileText,
  contactNumber: nullableText(64),
  email: emailSchema,
});

export const updateEmployeeSchema = createEmployeeSchema.partial().omit({ employeeNumber: true });

export const employeeIdParamSchema = z.object({
  id: z.coerce.bigint().refine((value) => value > 0n),
});

export const employeeDirectoryQuerySchema = z.object({
  search: z.string().trim().max(255),
  searchBy: z.enum(["all", "fullName", "employeeNumber", "nameOrId", "phone", "cnicNumber", "email"]).default("all"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const employeeLookupQuerySchema = z.object({
  search: z.string().trim().min(2).max(100),
});

export const deleteEmployeeSchema = z.object({
  confirm: z.literal(true),
});
