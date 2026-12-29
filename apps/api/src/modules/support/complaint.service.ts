import { Prisma, type PrismaClient, type SupportComplaint } from "@prisma/client";
import type { AuditService } from "../../shared/audit/audit.service.js";
import { runInTransaction } from "../../shared/db/transaction.js";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { complaintProgressRelation, complaintRelations, complaintSearch } from "./complaint.repository.js";
import type { AddComplaintProgress, CreateComplaint, UpdateComplaint } from "./complaint.schema.js";

type AuditContext = { actorUserId?: bigint; requestId: string };

function invalid(message: string): never {
  throw new AppError(ErrorCodes.VALIDATION_ERROR, message, 422);
}

function notFound(): never {
  throw new AppError(ErrorCodes.NOT_FOUND, "Complaint not found", 404);
}

function checkDates(complaint: Pick<SupportComplaint, "complaintDate" | "status" | "solvedOn">) {
  if (complaint.status === "CLOSE" && !complaint.solvedOn) invalid("Enter the actual Solved On date to close the complaint");
  if (complaint.solvedOn && complaint.solvedOn < complaint.complaintDate) {
    invalid("Solved On cannot be before Complain Date");
  }
}

async function lockComplaint(tx: Prisma.TransactionClient, id: bigint) {
  // Serialize status/date updates with progress writes for the same complaint.
  const rows = await tx.$queryRaw<{ complaint_id: bigint }[]>`
    SELECT complaint_id FROM support_complaints WHERE complaint_id = ${id} FOR UPDATE
  `;
  if (!rows.length) notFound();
  return tx.supportComplaint.findUniqueOrThrow({ where: { complaintId: id } });
}

export class ComplaintService {
  constructor(private readonly prisma: PrismaClient, private readonly audit: AuditService) {}

  async list(page: number, pageSize: number, search: string, includeContact: boolean) {
    const where = complaintSearch(search);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.supportComplaint.findMany({
        where, include: complaintRelations(includeContact),
        orderBy: [{ complaintDate: "desc" }, { complaintId: "desc" }],
        skip: (page - 1) * pageSize, take: pageSize,
      }),
      this.prisma.supportComplaint.count({ where }),
    ]);
    return { items, total };
  }

  async get(id: bigint, includeContact: boolean) {
    const row = await this.prisma.supportComplaint.findUnique({
      where: { complaintId: id },
      include: { ...complaintRelations(includeContact), progress: complaintProgressRelation },
    });
    return row ?? notFound();
  }

  async save(input: CreateComplaint, context: AuditContext, includeContact: boolean): Promise<SupportComplaint>;
  async save(input: UpdateComplaint, context: AuditContext, includeContact: boolean, id: bigint): Promise<SupportComplaint>;
  async save(input: CreateComplaint | UpdateComplaint, context: AuditContext, includeContact: boolean, id?: bigint) {
    try {
      return await runInTransaction(this.prisma, async (tx) => {
        const current = id === undefined ? undefined : await lockComplaint(tx, id);
        const complaint = { ...current, ...input } as CreateComplaint;
        checkDates({ ...complaint, solvedOn: complaint.solvedOn ?? null });

        let departmentId = input.departmentId;
        if (complaint.requesterId !== current?.requesterId) {
          const requester = await tx.employee.findUnique({
            where: { employeeId: complaint.requesterId },
            select: { isActive: true, departmentId: true, departmentRef: { select: { isActive: true } } },
          });
          if (!requester?.isActive) invalid("Select an active employee for Request By");
          if (departmentId === undefined) {
            departmentId = requester.departmentRef?.isActive ? requester.departmentId : null;
          }
        }
        if (complaint.assigneeId !== current?.assigneeId) {
          const assignee = await tx.employee.findUnique({
            where: { employeeId: complaint.assigneeId },
            select: { isActive: true },
          });
          if (!assignee?.isActive) invalid("Select an active employee for Job Assigned To");
        }
        if (departmentId != null && departmentId !== current?.departmentId) {
          const department = await tx.department.findUnique({
            where: { departmentId }, select: { isActive: true },
          });
          if (!department?.isActive) invalid("Select an active department");
        }
        if (current && complaint.complaintDate > current.complaintDate) {
          const earlierProgress = await tx.complaintProgress.findFirst({
            where: { complaintId: current.complaintId, progressDate: { lt: complaint.complaintDate } },
            select: { progressId: true },
          });
          if (earlierProgress) invalid("Complain Date cannot be after recorded progress");
        }
        const data = { ...input, departmentId };
        const row = current
          ? await tx.supportComplaint.update({
              where: { complaintId: current.complaintId }, data, include: complaintRelations(includeContact),
            })
          : await tx.supportComplaint.create({
              data: { ...complaint, departmentId }, include: complaintRelations(includeContact),
            });
        await this.audit.record({
          ...context, action: current ? "complaint.update" : "complaint.create",
          targetType: "support_complaint", targetId: row.complaintId.toString(), result: "success",
          metadata: { status: row.status, ...(current ? { previousStatus: current.status } : {}) },
        }, tx);
        return row;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new AppError(ErrorCodes.CONFLICT, "Complain Number is already in use", 409);
      }
      throw error;
    }
  }

  appendProgress(id: bigint, input: AddComplaintProgress, context: AuditContext) {
    return runInTransaction(this.prisma, async (tx) => {
      const complaint = await lockComplaint(tx, id);
      if (complaint.status !== "UNDER_PROCESS") {
        throw new AppError(ErrorCodes.CONFLICT, "Daily progress can only be added while Under Process", 409);
      }
      if (input.progressDate < complaint.complaintDate) invalid("Progress date cannot be before Complain Date");
      const entry = await tx.complaintProgress.create({ data: { ...input, complaintId: id } });
      await this.audit.record({
        ...context, action: "complaint.progress.add", targetType: "support_complaint",
        targetId: id.toString(), result: "success", metadata: { progressId: entry.progressId.toString() },
      }, tx);
      return entry;
    });
  }
}
