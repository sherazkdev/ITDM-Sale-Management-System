import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { validateBody } from "../../shared/http/validate.js";
import { createAuthenticate, requirePermission } from "../../shared/middleware/auth.middleware.js";
import { PermissionKeys } from "../../shared/auth/permissions.js";
import { asyncHandler } from "../../shared/http/async-handler.js";
import { sendSuccess } from "../../shared/http/response.js";
import { paginationMeta } from "../../shared/http/pagination.schema.js";
import { getRequestId } from "../../shared/middleware/request-id.js";
import { toPublicJson } from "../../shared/json/serialize.js";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import type { AuthService } from "../auth/auth.service.js";
import type { MaintenanceScheduleService } from "./maintenance-schedule.service.js";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const createMaintenanceScheduleSchema = z.object({
  title: z.string().trim().min(1).max(255),
  purchaseOrderId: z.coerce.bigint().optional(),
  contractId: z.coerce.bigint().optional(),
  vendorId: z.coerce.bigint().optional(),
  anchorDate: dateOnly,
  intervalMonths: z.coerce.number().int().min(1).max(24).optional(),
  endDate: dateOnly.optional(),
  reminderLeadDays: z.coerce.number().int().min(0).max(90).optional(),
  notes: z.string().max(4000).optional(),
});

export const updateMaintenanceScheduleSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    status: z.enum(["ACTIVE", "PAUSED", "ENDED"]).optional(),
    endDate: dateOnly.nullable().optional(),
    reminderLeadDays: z.coerce.number().int().min(0).max(90).optional(),
    notes: z.string().max(4000).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "No fields to update" });

export const completeMaintenancePeriodSchema = z.object({
  dueDate: dateOnly,
  completionDate: dateOnly,
  cost: z.coerce.number().nonnegative().optional(),
  remarks: z.string().max(4000).optional(),
});

function parseId(raw: string): bigint {
  if (!/^\d+$/.test(raw)) throw new AppError(ErrorCodes.BAD_REQUEST, "Invalid schedule id", 400);
  return BigInt(raw);
}

function optionalBigint(v: unknown): bigint | undefined {
  return typeof v === "string" && /^\d+$/.test(v) ? BigInt(v) : undefined;
}

export function createMaintenanceScheduleRouter(deps: {
  service: MaintenanceScheduleService;
  authService: AuthService;
}): Router {
  const router = Router();
  const { service } = deps;
  router.use(createAuthenticate(deps.authService));

  router.get(
    "/",
    requirePermission(PermissionKeys.maintenanceRead),
    asyncHandler(async (req: Request, res: Response) => {
      const page = Math.max(1, Number(req.query.page) || 1);
      const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
      const dueState =
        req.query.dueState === "OVERDUE" || req.query.dueState === "DUE_SOON" ? req.query.dueState : undefined;
      const status =
        typeof req.query.status === "string" && /^(ACTIVE|PAUSED|ENDED)$/.test(req.query.status)
          ? req.query.status
          : undefined;
      const result = await service.list(
        { page, pageSize },
        {
          status,
          dueState,
          purchaseOrderId: optionalBigint(req.query.purchaseOrderId),
          contractId: optionalBigint(req.query.contractId),
          search: typeof req.query.search === "string" ? req.query.search.slice(0, 128) : undefined,
        },
      );
      sendSuccess(res, toPublicJson(result.items), {
        requestId: getRequestId(req),
        ...paginationMeta(page, pageSize, result.total),
      });
    }),
  );

  router.post(
    "/",
    requirePermission(PermissionKeys.maintenanceManage),
    validateBody(createMaintenanceScheduleSchema),
    asyncHandler(async (req: Request, res: Response) => {
      const row = await service.create(req.body as z.infer<typeof createMaintenanceScheduleSchema>, {
        actorUserId: req.principal?.userId,
        requestId: getRequestId(req),
      });
      sendSuccess(res, toPublicJson(row), { requestId: getRequestId(req) }, 201);
    }),
  );

  router.get(
    "/:id",
    requirePermission(PermissionKeys.maintenanceRead),
    asyncHandler(async (req: Request, res: Response) => {
      const row = await service.getById(parseId(String(req.params.id)));
      sendSuccess(res, toPublicJson(row), { requestId: getRequestId(req) });
    }),
  );

  router.patch(
    "/:id",
    requirePermission(PermissionKeys.maintenanceManage),
    validateBody(updateMaintenanceScheduleSchema),
    asyncHandler(async (req: Request, res: Response) => {
      const row = await service.update(
        parseId(String(req.params.id)),
        req.body as z.infer<typeof updateMaintenanceScheduleSchema>,
        { actorUserId: req.principal?.userId, requestId: getRequestId(req) },
      );
      sendSuccess(res, toPublicJson(row), { requestId: getRequestId(req) });
    }),
  );

  router.post(
    "/:id/complete",
    requirePermission(PermissionKeys.maintenanceManage),
    validateBody(completeMaintenancePeriodSchema),
    asyncHandler(async (req: Request, res: Response) => {
      const result = await service.completePeriod(
        parseId(String(req.params.id)),
        req.body as z.infer<typeof completeMaintenancePeriodSchema>,
        { actorUserId: req.principal?.userId, requestId: getRequestId(req) },
      );
      sendSuccess(res, toPublicJson(result), { requestId: getRequestId(req) }, result.replayed ? 200 : 201);
    }),
  );

  return router;
}
