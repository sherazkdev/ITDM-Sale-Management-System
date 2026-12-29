import { ComplaintLocation, ComplaintStatus } from "@prisma/client";
import { z } from "zod";
import { isComplaintDate } from "../../shared/domain/complaint.js";

const date = z.string().refine(isComplaintDate, "Enter a valid calendar date").transform((value) => new Date(value));
const id = z.string().regex(/^[1-9]\d{0,18}$/).transform(BigInt)
  .refine((value) => value <= 9223372036854775807n, "Invalid record ID");
export const complaintIdSchema = id;

export const createComplaintSchema = z.object({
  complaintNumber: z.string().trim().min(1).max(64),
  complaintDate: date,
  requesterId: id,
  location: z.nativeEnum(ComplaintLocation),
  departmentId: id.nullable().optional(),
  complaintType: z.string().trim().min(1).max(255),
  assigneeId: id,
  status: z.nativeEnum(ComplaintStatus),
  solvedOn: date.optional(),
  solutionDetail: z.string().trim().max(10000).nullable().optional(),
}).strict();

export const updateComplaintSchema = createComplaintSchema.partial().refine(
  (input) => Object.keys(input).length > 0,
  "Provide at least one field to update",
);

export const complaintProgressSchema = z.object({
  progressDate: date,
  details: z.string().trim().min(1).max(10000),
}).strict();

export type CreateComplaint = z.output<typeof createComplaintSchema>;
export type UpdateComplaint = z.output<typeof updateComplaintSchema>;
export type AddComplaintProgress = z.output<typeof complaintProgressSchema>;
