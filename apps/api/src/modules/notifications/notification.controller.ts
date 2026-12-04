import type { Request, Response } from "express";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { asyncHandler } from "../../shared/http/async-handler.js";
import { paginationMeta } from "../../shared/http/pagination.schema.js";
import { sendSuccess } from "../../shared/http/response.js";
import { getRequestId } from "../../shared/middleware/request-id.js";
import { toPublicJson } from "../../shared/json/serialize.js";
import type { NotificationService } from "./notification.service.js";
import type { AppEnv } from "../../shared/config/env.js";
import { notificationListQuerySchema } from "./notification-list.query.js";

function parseId(raw: string): bigint {
  if (!/^\d+$/.test(raw)) {
    throw new AppError(ErrorCodes.BAD_REQUEST, "Invalid id", 400);
  }
  return BigInt(raw);
}

export class NotificationController {
  constructor(
    private readonly service: NotificationService,
    private readonly env: AppEnv,
  ) {}

  list = asyncHandler(async (req: Request, res: Response) => {
    const parsed = notificationListQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(ErrorCodes.BAD_REQUEST, parsed.error.message, 400);
    }
    const query = parsed.data;
    const result = await this.service.list(query, req.principal?.userId);
    sendSuccess(res, toPublicJson(result.items), {
      requestId: getRequestId(req),
      ...paginationMeta(query.page, query.pageSize, result.total),
    });
  });

  unreadCount = asyncHandler(async (req: Request, res: Response) => {
    const count = await this.service.unreadCount(req.principal?.userId);
    sendSuccess(res, { count }, { requestId: getRequestId(req) });
  });

  markRead = asyncHandler(async (req: Request, res: Response) => {
    const row = await this.service.markRead(parseId(String(req.params.id)), req.principal?.userId);
    if (!row) {
      throw new AppError(ErrorCodes.NOT_FOUND, "Notification not found", 404);
    }
    sendSuccess(res, toPublicJson(row), { requestId: getRequestId(req) });
  });

  /** Manual trigger for a scan job — non-production only (production uses the in-process scheduler). */
  runJobWith = (job: (asOf: Date) => Promise<unknown>) =>
    asyncHandler(async (req: Request, res: Response) => {
      if (this.env.NODE_ENV === "production") {
        throw new AppError(ErrorCodes.FORBIDDEN, "Job endpoint disabled in production", 403);
      }
      const body = req.body as { asOf?: unknown } | undefined;
      const asOfRaw = body?.asOf;
      const asOf =
        typeof asOfRaw === "string" && !Number.isNaN(Date.parse(asOfRaw))
          ? new Date(asOfRaw)
          : new Date();
      const result = await job(asOf);
      sendSuccess(res, toPublicJson(result), { requestId: getRequestId(req) });
    });

  runExpiryJob = this.runJobWith((asOf) => this.service.runExpiryScan(asOf));
}
