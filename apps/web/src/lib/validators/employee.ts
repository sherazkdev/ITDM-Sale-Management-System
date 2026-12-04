import { z } from "zod";

const optionalText = (max: number) => z.string().max(max).optional().or(z.literal(""));

const optionalEmail = z.union([z.string().email().max(255), z.literal("")]).optional();

const optionalCnic = z
  .string()
  .refine((value) => /^[0-9 -]*$/.test(value), "CNIC must contain only digits and optional separators")
  .refine(
    (value) => value === "" || value.replace(/[ -]/g, "").length === 13,
    "CNIC must contain exactly 13 digits",
  )
  .optional();

const optionalJoiningDate = z
  .string()
  .refine((value) => {
    if (!value) return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Joining date must be a valid YYYY-MM-DD date")
  .optional()
  .or(z.literal(""));

export const createEmployeeSchema = z.object({
  employeeNumber: z.string().trim().min(1, "Employee number is required").max(64),
  fullName: z.string().trim().min(1, "Full name is required").max(255),
  departmentId: z.string().regex(/^\d+$/).optional().or(z.literal("")),
  department: optionalText(128),
  designation: optionalText(128),
  cnicNumber: optionalCnic,
  officialPhone: optionalText(64),
  officialEmail: optionalEmail,
  personalPhone: optionalText(64),
  personalEmail: optionalEmail,
  joiningDate: optionalJoiningDate,
  contactNumber: optionalText(64),
  email: optionalEmail,
});

export const updateEmployeeSchema = createEmployeeSchema.omit({ employeeNumber: true }).partial();

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
