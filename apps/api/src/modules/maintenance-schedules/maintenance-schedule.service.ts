import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { MaintenanceStatus } from "../../shared/domain/maintenance-status.js";
import {
  daysUntil,
  isoDateOnly,
  scheduleDueDate,
  scheduleDueState,
  toDateOnlyUtc,
  todayInTimeZone,
} from "../../shared/domain/calendar-months.js";
import { listSuperAdminUserIds } from "../../shared/auth/super-admin-users.js";
import { toDecimal } from "../../shared/money/decimal-math.js";

export const ScheduleStatus = { active: "ACTIVE", paused: "PAUSED", ended: "ENDED" } as const;

type Ctx = { actorUserId?: bigint; requestId?: string };

const scheduleInclude = {
  purchaseOrder: { select: { purchaseOrderId: true, poNumber: true, contractId: true, vendorId: true } },
  contract: { select: { contractId: true, contractNumber: true, vendorId: true, expiryDate: true } },
  vendor: { select: { vendorId: true, vendorName: true } },
} satisfies Prisma.MaintenanceScheduleInclude;

type ScheduleRow = Prisma.MaintenanceScheduleGetPayload<{ include: typeof scheduleInclude }>;

function present(row: ScheduleRow, asOf: Date) {
  return {
    ...row,
    dueState: scheduleDueState({
      status: row.status,
      nextDueDate: row.nextDueDate,
      reminderLeadDays: row.reminderLeadDays,
      asOf,
    }),
    daysUntilDue: daysUntil(asOf, row.nextDueDate),
    upcomingDueDates: [0, 1, 2, 3].map((k) =>
      isoDateOnly(scheduleDueDate(row.anchorDate, row.intervalMonths, row.completedPeriods + k)),
    ),
  };
}

export class MaintenanceScheduleService {
  constructor(private readonly prisma: PrismaClient) {}

  private today() {
    return todayInTimeZone();
  }

  /** Validates parent links: PO and/or contract must exist and agree with each other and the vendor. */
  private async resolveParents(input: {
    purchaseOrderId?: bigint | null;
    contractId?: bigint | null;
    vendorId?: bigint | null;
  }) {
    if (!input.purchaseOrderId && !input.contractId) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR,
        "A maintenance schedule must be linked to a purchase order or a contract",
        422,
      );
    }
    let vendorId: bigint | null = input.vendorId ?? null;
    let contractId: bigint | null = input.contractId ?? null;
    if (input.purchaseOrderId) {
      const po = await this.prisma.purchaseOrder.findUnique({
        where: { purchaseOrderId: input.purchaseOrderId },
      });
      if (!po) throw new AppError(ErrorCodes.VALIDATION_ERROR, "Purchase order not found", 422);
      if (contractId && po.contractId !== contractId) {
        throw new AppError(
          ErrorCodes.VALIDATION_ERROR,
          "The selected contract is not the contract linked to this purchase order",
          422,
        );
      }
      if (vendorId && vendorId !== po.vendorId) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "Vendor must match the purchase order vendor", 422);
      }
      vendorId = po.vendorId;
      contractId = contractId ?? po.contractId ?? null;
    }
    if (contractId) {
      const contract = await this.prisma.contract.findUnique({ where: { contractId } });
      if (!contract) throw new AppError(ErrorCodes.VALIDATION_ERROR, "Contract not found", 422);
      if (vendorId && vendorId !== contract.vendorId) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, "Vendor must match the contract vendor", 422);
      }
      vendorId = contract.vendorId;
    }
    return { vendorId, contractId };
  }

  async create(
    input: {
      title: string;
      purchaseOrderId?: bigint;
      contractId?: bigint;
      vendorId?: bigint;
      anchorDate: string;
      intervalMonths?: number;
      endDate?: string;
      reminderLeadDays?: number;
      notes?: string;
    },
    ctx: Ctx,
  ) {
    const { vendorId, contractId } = await this.resolveParents(input);
    const anchor = toDateOnlyUtc(input.anchorDate);
    const endDate = input.endDate ? toDateOnlyUtc(input.endDate) : null;
    if (endDate && endDate.getTime() < anchor.getTime()) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, "End date cannot be before the first due date", 422);
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.maintenanceSchedule.create({
        data: {
          title: input.title.trim(),
          purchaseOrderId: input.purchaseOrderId ?? null,
          contractId,
          vendorId,
          anchorDate: anchor,
          intervalMonths: input.intervalMonths ?? 3,
          nextDueDate: anchor,
          endDate,
          reminderLeadDays: input.reminderLeadDays ?? 14,
          notes: input.notes?.trim() || null,
          createdByUserId: ctx.actorUserId ?? null,
        },
        include: scheduleInclude,
      });
      await tx.auditLog.create({
        data: {
          actorUserId: ctx.actorUserId,
          action: "maintenance_schedule.create",
          targetType: "maintenance_schedule",
          targetId: String(created.scheduleId),
          result: "success",
          requestId: ctx.requestId,
          metadata: {
            anchorDate: isoDateOnly(anchor),
            intervalMonths: created.intervalMonths,
            purchaseOrderId: created.purchaseOrderId ? String(created.purchaseOrderId) : null,
            contractId: created.contractId ? String(created.contractId) : null,
          },
        },
      });
      return created;
    });
    return present(row, this.today());
  }

  async getById(scheduleId: bigint) {
    const row = await this.prisma.maintenanceSchedule.findUnique({
      where: { scheduleId },
      include: {
        ...scheduleInclude,
        records: { orderBy: { scheduleDueDate: "desc" } },
      },
    });
    if (!row) throw new AppError(ErrorCodes.NOT_FOUND, "Maintenance schedule not found", 404);
    return present(row, this.today());
  }

  async list(
    query: { page: number; pageSize: number },
    filters: {
      status?: string;
      dueState?: "OVERDUE" | "DUE_SOON";
      purchaseOrderId?: bigint;
      contractId?: bigint;
      search?: string;
    },
  ) {
    const today = this.today();
    const and: Prisma.MaintenanceScheduleWhereInput[] = [];
    if (filters.status) and.push({ status: filters.status });
    if (filters.purchaseOrderId) and.push({ purchaseOrderId: filters.purchaseOrderId });
    if (filters.contractId) and.push({ contractId: filters.contractId });
    if (filters.dueState === "OVERDUE") {
      and.push({ status: ScheduleStatus.active, nextDueDate: { lt: today } });
    } else if (filters.dueState === "DUE_SOON") {
      // Lead days vary per row; narrow in SQL to the 90-day maximum and filter exactly below.
      and.push({
        status: ScheduleStatus.active,
        nextDueDate: { gte: today, lte: new Date(today.getTime() + 90 * 86_400_000) },
      });
    }
    if (filters.search?.trim()) {
      const q = filters.search.trim();
      and.push({
        OR: [
          { title: { contains: q, mode: "insensitive" } },
          { purchaseOrder: { poNumber: { contains: q, mode: "insensitive" } } },
          { contract: { contractNumber: { contains: q, mode: "insensitive" } } },
        ],
      });
    }
    const where: Prisma.MaintenanceScheduleWhereInput = and.length ? { AND: and } : {};
    const [rows, total] = await Promise.all([
      this.prisma.maintenanceSchedule.findMany({
        where,
        include: scheduleInclude,
        orderBy: [{ nextDueDate: "asc" }, { scheduleId: "asc" }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.maintenanceSchedule.count({ where }),
    ]);
    let items = rows.map((r) => present(r, today));
    if (filters.dueState === "DUE_SOON") items = items.filter((r) => r.dueState === "DUE_SOON");
    return { items, total };
  }

  async update(
    scheduleId: bigint,
    input: {
      title?: string;
      status?: "ACTIVE" | "PAUSED" | "ENDED";
      endDate?: string | null;
      reminderLeadDays?: number;
      notes?: string | null;
    },
    ctx: Ctx,
  ) {
    const existing = await this.prisma.maintenanceSchedule.findUnique({ where: { scheduleId } });
    if (!existing) throw new AppError(ErrorCodes.NOT_FOUND, "Maintenance schedule not found", 404);
    if (existing.status === ScheduleStatus.ended && input.status && input.status !== ScheduleStatus.ended) {
      throw new AppError(ErrorCodes.CONFLICT, "An ended schedule cannot be reactivated — create a new one", 409);
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.maintenanceSchedule.update({
        where: { scheduleId },
        data: {
          ...(input.title ? { title: input.title.trim() } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(input.endDate !== undefined
            ? { endDate: input.endDate ? toDateOnlyUtc(input.endDate) : null }
            : {}),
          ...(input.reminderLeadDays !== undefined ? { reminderLeadDays: input.reminderLeadDays } : {}),
          ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
        },
        include: scheduleInclude,
      });
      await tx.auditLog.create({
        data: {
          actorUserId: ctx.actorUserId,
          action: "maintenance_schedule.update",
          targetType: "maintenance_schedule",
          targetId: String(scheduleId),
          result: "success",
          requestId: ctx.requestId,
          metadata: { changedFields: Object.keys(input), fromStatus: existing.status },
        },
      });
      return updated;
    });
    return present(row, this.today());
  }

  /**
   * Mark the CURRENT period completed. Idempotent: replaying the same dueDate returns the existing
   * record; completing any other period is rejected. Advances exactly one period from the anchor.
   */
  async completePeriod(
    scheduleId: bigint,
    input: { dueDate: string; completionDate: string; cost?: number; remarks?: string },
    ctx: Ctx,
  ) {
    const due = toDateOnlyUtc(input.dueDate);
    const completion = toDateOnlyUtc(input.completionDate);
    if (input.cost !== undefined && input.cost < 0) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, "Cost must be non-negative", 422);
    }
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT schedule_id FROM maintenance_schedules WHERE schedule_id = ${scheduleId} FOR UPDATE`;
      const schedule = await tx.maintenanceSchedule.findUnique({ where: { scheduleId } });
      if (!schedule) throw new AppError(ErrorCodes.NOT_FOUND, "Maintenance schedule not found", 404);

      const existing = await tx.maintenanceRecord.findUnique({
        where: { scheduleId_scheduleDueDate: { scheduleId, scheduleDueDate: due } },
      });
      if (existing) return { record: existing, replayed: true };

      if (schedule.status !== ScheduleStatus.active) {
        throw new AppError(ErrorCodes.CONFLICT, `Schedule is ${schedule.status.toLowerCase()}`, 409);
      }
      if (isoDateOnly(schedule.nextDueDate) !== isoDateOnly(due)) {
        throw new AppError(
          ErrorCodes.CONFLICT,
          `Only the current period (due ${isoDateOnly(schedule.nextDueDate)}) can be completed`,
          409,
        );
      }
      const record = await tx.maintenanceRecord.create({
        data: {
          maintenanceType: schedule.title.slice(0, 128),
          requestDate: due,
          completionDate: completion,
          status: MaintenanceStatus.completed,
          cost: input.cost !== undefined ? toDecimal(input.cost) : undefined,
          remarks: input.remarks?.trim() || null,
          scheduleId,
          scheduleDueDate: due,
          purchaseOrderId: schedule.purchaseOrderId,
          contractId: schedule.contractId,
          vendorId: schedule.vendorId,
        },
      });
      const completedPeriods = schedule.completedPeriods + 1;
      const nextDueDate = scheduleDueDate(schedule.anchorDate, schedule.intervalMonths, completedPeriods);
      const ended = schedule.endDate !== null && nextDueDate.getTime() > schedule.endDate.getTime();
      await tx.maintenanceSchedule.update({
        where: { scheduleId },
        data: {
          completedPeriods,
          nextDueDate,
          lastCompletedDate: completion,
          ...(ended ? { status: ScheduleStatus.ended } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: ctx.actorUserId,
          action: "maintenance_schedule.complete_period",
          targetType: "maintenance_schedule",
          targetId: String(scheduleId),
          result: "success",
          requestId: ctx.requestId,
          metadata: {
            dueDate: isoDateOnly(due),
            completionDate: isoDateOnly(completion),
            maintenanceId: String(record.maintenanceId),
            nextDueDate: isoDateOnly(nextDueDate),
            ended,
          },
        },
      });
      return { record, replayed: false };
    });
    return { ...result, schedule: await this.getById(scheduleId) };
  }

  /**
   * Upcoming / overdue reminders for Super Admin recipients. One UPCOMING and at most one OVERDUE
   * event per schedule period and recipient (dedupe key), so repeated scans never spam.
   */
  async runReminderScan(asOf: Date = new Date()) {
    const today = todayInTimeZone(undefined, asOf);
    const recipients = await listSuperAdminUserIds(this.prisma);
    if (recipients.length === 0) return { created: 0, recipients: 0, scanned: 0 };
    const horizon = new Date(today.getTime() + 90 * 86_400_000);
    const schedules = await this.prisma.maintenanceSchedule.findMany({
      where: { status: ScheduleStatus.active, nextDueDate: { lte: horizon } },
      include: { purchaseOrder: { select: { poNumber: true } }, contract: { select: { contractNumber: true } } },
    });
    let created = 0;
    for (const s of schedules) {
      const d = daysUntil(today, s.nextDueDate);
      if (d > s.reminderLeadDays) continue;
      const eventType = d < 0 ? "MAINTENANCE_OVERDUE" : "MAINTENANCE_DUE";
      for (const recipientUserId of recipients) {
        const dedupeKey = `${eventType}:${s.scheduleId}:${isoDateOnly(s.nextDueDate)}:u${recipientUserId}`;
        try {
          await this.prisma.notificationEvent.create({
            data: {
              eventType,
              entityType: "maintenance_schedule",
              entityId: String(s.scheduleId),
              dueOn: s.nextDueDate,
              dedupeKey,
              recipientUserId,
              payload: {
                title: s.title,
                poNumber: s.purchaseOrder?.poNumber ?? null,
                contractNumber: s.contract?.contractNumber ?? null,
                dueDate: isoDateOnly(s.nextDueDate),
                daysUntil: d,
              },
            },
          });
          created++;
        } catch (err) {
          if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
        }
      }
    }
    return { created, recipients: recipients.length, scanned: schedules.length };
  }
}
