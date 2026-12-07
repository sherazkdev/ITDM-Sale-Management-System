import type { Prisma, PrismaClient } from "@prisma/client";
import type { AppEnv } from "../../shared/config/env.js";
import { listSuperAdminUserIds } from "../../shared/auth/super-admin-users.js";
import {
  EXPIRY_REMINDER_MAX_LEAD_DAYS,
  dateOnlyIso,
  daysUntilExpiryDateOnly,
  resolveDueExpiryMilestone,
  startOfUtcDay,
} from "../../shared/domain/expiry-reminder-policy.js";
import type { NotificationListQuery } from "./notification-list.query.js";
import { PurchaseOrderStatus } from "../../shared/domain/purchase-order-status.js";

const LICENSE_INACTIVE = new Set(["inactive", "cancelled", "expired", "retired"]);
const EXPIRY_SCAN_BATCH_SIZE = 200;

type ExpiryTarget = {
  entityType: string;
  entityId: string;
  eventType: string;
  expiry: Date;
  milestoneDays: number;
  payload: Record<string, unknown>;
};

export class NotificationService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
  ) {}

  private recipientWhere(userId: bigint): Prisma.NotificationEventWhereInput {
    return {
      OR: [{ recipientUserId: userId }, { recipientUserId: null }],
    };
  }

  async runExpiryScan(asOf: Date = new Date()) {
    const asOfDay = startOfUtcDay(asOf);
    const horizon = new Date(asOfDay.getTime() + EXPIRY_REMINDER_MAX_LEAD_DAYS * 86_400_000);
    const recipients = await listSuperAdminUserIds(this.prisma);
    if (recipients.length === 0) {
      return {
        created: 0,
        leadDays: this.env.NOTIFICATION_LEAD_DAYS,
        milestones: EXPIRY_REMINDER_MAX_LEAD_DAYS,
        recipients: 0,
        poExpirySource: "purchase_orders.valid_until when set",
      };
    }

    let created = 0;

    const flushBatch = async (targets: ExpiryTarget[]) => {
      if (targets.length === 0) return;
      let rows: Prisma.NotificationEventCreateManyInput[] = [];
      const flushRows = async () => {
        if (!rows.length) return;
        const res = await this.prisma.notificationEvent.createMany({ data: rows, skipDuplicates: true });
        created += res.count;
        rows = [];
      };
      for (const target of targets) {
        for (const recipientUserId of recipients) {
          rows.push({
            eventType: target.eventType,
            entityType: target.entityType,
            entityId: target.entityId,
            dueOn: target.expiry,
            dedupeKey: `${target.eventType}:${target.entityId}:${dateOnlyIso(target.expiry)}:d${target.milestoneDays}:u${recipientUserId}`,
            recipientUserId,
            payload: target.payload as Prisma.InputJsonValue,
          });
          if (rows.length === EXPIRY_SCAN_BATCH_SIZE) await flushRows();
        }
      }
      await flushRows();
    };

    // Bounded batch scan for contracts (no lower-bound cutoff: missed reminders never silently expire)
    // Fix the upper ID boundary so concurrent inserts cannot extend this pass forever.
    // Changes behind the cursor are picked up by the next idempotent scan.
    const contractCursorEnd = await this.prisma.contract.findFirst({
      orderBy: { contractId: "desc" }, select: { contractId: true },
    });
    let contractCursor: bigint | undefined;
    while (contractCursorEnd) {
      const contracts = await this.prisma.contract.findMany({
        where: { expiryDate: { lte: horizon }, contractId: { gt: contractCursor, lte: contractCursorEnd.contractId } },
        orderBy: { contractId: "asc" },
        take: EXPIRY_SCAN_BATCH_SIZE,

      });
      if (contracts.length === 0) break;
      contractCursor = contracts[contracts.length - 1]?.contractId;
      const targets: ExpiryTarget[] = [];
      for (const c of contracts) {
        const daysUntil = daysUntilExpiryDateOnly(asOfDay, c.expiryDate);
        const milestoneDays = resolveDueExpiryMilestone(daysUntil);
        if (milestoneDays === null) continue;
        targets.push({
          entityType: "contract",
          entityId: String(c.contractId),
          eventType: "CONTRACT_EXPIRY",
          expiry: c.expiryDate,
          milestoneDays,
          payload: {
            contractNumber: c.contractNumber,
            daysUntil,
            ...(milestoneDays !== daysUntil ? { caughtUpMilestone: milestoneDays } : {}),
            expiryDate: dateOnlyIso(c.expiryDate),
            policy: "Client Prompt #25 — in-app milestone reminder for Super Admin",
          },
        });
      }
      await flushBatch(targets);
      if (contracts.length < EXPIRY_SCAN_BATCH_SIZE) break;
    }

    // Bounded batch scan for active software licenses
    // Fix the upper ID boundary so concurrent inserts cannot extend this pass forever.
    // Changes behind the cursor are picked up by the next idempotent scan.
    const licenseCursorEnd = await this.prisma.softwareLicense.findFirst({
      orderBy: { licenseId: "desc" }, select: { licenseId: true },
    });
    let licenseCursor: bigint | undefined;
    while (licenseCursorEnd) {
      const licenses = await this.prisma.softwareLicense.findMany({
        where: { expiryDate: { lte: horizon }, licenseId: { gt: licenseCursor, lte: licenseCursorEnd.licenseId } },
        orderBy: { licenseId: "asc" },
        take: EXPIRY_SCAN_BATCH_SIZE,

      });
      if (licenses.length === 0) break;
      licenseCursor = licenses[licenses.length - 1]?.licenseId;
      const targets: ExpiryTarget[] = [];
      for (const l of licenses) {
        if (LICENSE_INACTIVE.has(l.status.toLowerCase())) continue;
        const daysUntil = daysUntilExpiryDateOnly(asOfDay, l.expiryDate);
        const milestoneDays = resolveDueExpiryMilestone(daysUntil);
        if (milestoneDays === null) continue;
        targets.push({
          entityType: "software_license",
          entityId: String(l.licenseId),
          eventType: "LICENSE_EXPIRY",
          expiry: l.expiryDate,
          milestoneDays,
          payload: {
            softwareName: l.softwareName,
            daysUntil,
            ...(milestoneDays !== daysUntil ? { caughtUpMilestone: milestoneDays } : {}),
            expiryDate: dateOnlyIso(l.expiryDate),
            policy: "Client Prompt #25 — in-app milestone reminder for Super Admin",
          },
        });
      }
      await flushBatch(targets);
      if (licenses.length < EXPIRY_SCAN_BATCH_SIZE) break;
    }

    // Bounded batch scan for non-cancelled purchase orders with validUntil
    // Fix the upper ID boundary so concurrent inserts cannot extend this pass forever.
    // Changes behind the cursor are picked up by the next idempotent scan.
    const poCursorEnd = await this.prisma.purchaseOrder.findFirst({
      orderBy: { purchaseOrderId: "desc" }, select: { purchaseOrderId: true },
    });
    let poCursor: bigint | undefined;
    while (poCursorEnd) {
      const purchaseOrders = await this.prisma.purchaseOrder.findMany({
        where: {
          purchaseOrderId: { gt: poCursor, lte: poCursorEnd.purchaseOrderId },
          validUntil: { not: null, lte: horizon },
          status: { not: PurchaseOrderStatus.cancelled },
        },
        orderBy: { purchaseOrderId: "asc" },
        take: EXPIRY_SCAN_BATCH_SIZE,

      });
      if (purchaseOrders.length === 0) break;
      poCursor = purchaseOrders[purchaseOrders.length - 1]?.purchaseOrderId;
      const targets: ExpiryTarget[] = [];
      for (const po of purchaseOrders) {
        if (!po.validUntil) continue;
        const daysUntil = daysUntilExpiryDateOnly(asOfDay, po.validUntil);
        const milestoneDays = resolveDueExpiryMilestone(daysUntil);
        if (milestoneDays === null) continue;
        targets.push({
          entityType: "purchase_order",
          entityId: String(po.purchaseOrderId),
          eventType: "PO_VALID_UNTIL",
          expiry: po.validUntil,
          milestoneDays,
          payload: {
            poNumber: po.poNumber,
            daysUntil,
            ...(milestoneDays !== daysUntil ? { caughtUpMilestone: milestoneDays } : {}),
            validUntil: dateOnlyIso(po.validUntil),
            policy: "Client Prompt #25 — reminder on valid_until; no invented dates",
          },
        });
      }
      await flushBatch(targets);
      if (purchaseOrders.length < EXPIRY_SCAN_BATCH_SIZE) break;
    }

    return {
      created,
      leadDays: EXPIRY_REMINDER_MAX_LEAD_DAYS,
      milestones: EXPIRY_REMINDER_MAX_LEAD_DAYS,
      recipients: recipients.length,
      poExpirySource: "purchase_orders.valid_until when set",
    };
  }

  buildListWhere(
    query: NotificationListQuery,
    asOf: Date = new Date(),
    recipientUserId?: bigint,
  ): Prisma.NotificationEventWhereInput {
    const and: Prisma.NotificationEventWhereInput[] = [];

    if (recipientUserId !== undefined) {
      and.push(this.recipientWhere(recipientUserId));
    }

    if (query.read === "unread") and.push({ readAt: null });
    else if (query.read === "read") and.push({ NOT: { readAt: null } });

    if (query.expiringSoon) {
      const leadDays = Math.max(this.env.NOTIFICATION_LEAD_DAYS, EXPIRY_REMINDER_MAX_LEAD_DAYS);
      const from = startOfUtcDay(asOf);
      const to = new Date(from.getTime() + leadDays * 86_400_000);
      and.push({ dueOn: { gte: from, lte: to } });
    }

    if (query.eventType) {
      and.push({ eventType: query.eventType });
    }

    if (query.dueFrom) {
      and.push({ dueOn: { gte: new Date(`${query.dueFrom}T00:00:00.000Z`) } });
    }
    if (query.dueTo) {
      and.push({ dueOn: { lte: new Date(`${query.dueTo}T23:59:59.999Z`) } });
    }

    if (query.search) {
      const q = query.search;
      and.push({
        OR: [
          { eventType: { contains: q, mode: "insensitive" } },
          { entityType: { contains: q, mode: "insensitive" } },
          { entityId: { contains: q, mode: "insensitive" } },
        ],
      });
    }

    return and.length ? { AND: and } : {};
  }

  async list(query: NotificationListQuery, recipientUserId?: bigint) {
    const where = this.buildListWhere(query, new Date(), recipientUserId);
    const page = query.page;
    const pageSize = query.pageSize;
    const [items, total] = await Promise.all([
      this.prisma.notificationEvent.findMany({
        where,
        orderBy: { dueOn: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.notificationEvent.count({ where }),
    ]);
    return { items, total };
  }

  async unreadCount(recipientUserId?: bigint) {
    const where: Prisma.NotificationEventWhereInput = { readAt: null };
    if (recipientUserId !== undefined) {
      return this.prisma.notificationEvent.count({
        where: { AND: [where, this.recipientWhere(recipientUserId)] },
      });
    }
    return this.prisma.notificationEvent.count({ where });
  }

  async markRead(notificationEventId: bigint, recipientUserId?: bigint) {
    const row = await this.prisma.notificationEvent.findUnique({
      where: { notificationEventId },
    });
    if (!row) {
      return null;
    }
    if (
      recipientUserId !== undefined &&
      row.recipientUserId !== null &&
      row.recipientUserId !== recipientUserId
    ) {
      return null;
    }
    return this.prisma.notificationEvent.update({
      where: { notificationEventId },
      data: { readAt: new Date() },
    });
  }
}
