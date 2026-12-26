import type { Request, Response } from "express";
import type { z } from "zod";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { canViewAssetPurchaseCosts } from "../../shared/auth/finance-access.js";
import { asyncHandler } from "../../shared/http/async-handler.js";
import { paginationMeta } from "../../shared/http/pagination.schema.js";
import { parseListPagination } from "../../shared/http/parse-list-query.js";
import { sendSuccess } from "../../shared/http/response.js";
import { getRequestId } from "../../shared/middleware/request-id.js";
import { toPublicJson } from "../../shared/json/serialize.js";
import {
  changeAssetStatusSchema,
  registerAssetSchema,
  updateAssetMetadataSchema,
} from "./asset.schema.js";
import type { AssetService } from "./asset.service.js";

type RegisterBody = z.infer<typeof registerAssetSchema>;
type UpdateBody = z.infer<typeof updateAssetMetadataSchema>;
type ChangeStatusBody = z.infer<typeof changeAssetStatusSchema>;

function parseAssetId(raw: string): bigint {
  if (!/^\d+$/.test(raw)) {
    throw new AppError(ErrorCodes.BAD_REQUEST, "Invalid asset id", 400);
  }
  return BigInt(raw);
}

function canViewFinancials(req: Request): boolean {
  const p = req.principal?.permissions;
  return p ? canViewAssetPurchaseCosts(p) : false;
}

export class AssetController {
  constructor(private readonly service: AssetService) {}

  register = asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as RegisterBody;
    const includeFinancials = canViewFinancials(req);
    if (body.purchaseCost !== undefined && !includeFinancials) {
      throw new AppError(
        ErrorCodes.FORBIDDEN,
        "Missing permission to record asset purchase cost",
        403,
      );
    }
    const asset = await this.service.register(
      body,
      {
        actorUserId: req.principal?.userId,
        requestId: getRequestId(req),
      },
      { includeFinancials },
    );
    sendSuccess(res, toPublicJson(asset), { requestId: getRequestId(req) }, 201);
  });

  list = asyncHandler(async (req: Request, res: Response) => {
    const pagination = parseListPagination(req, { sortDir: "asc" });
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const assigneeEmployeeId = req.query.assigneeEmployeeId === undefined
      ? undefined
      : parseAssetId(String(req.query.assigneeEmployeeId));
    const categoryId =
      typeof req.query.categoryId === "string" && /^\d+$/.test(req.query.categoryId)
        ? BigInt(req.query.categoryId)
        : undefined;
    const result = await this.service.list(
      pagination,
      { search, categoryId, status, assigneeEmployeeId },
      { includeFinancials: canViewFinancials(req) },
    );
    sendSuccess(res, toPublicJson(result.items), {
      requestId: getRequestId(req),
      ...paginationMeta(pagination.page, pagination.pageSize, result.total),
    });
  });

  getById = asyncHandler(async (req: Request, res: Response) => {
    const asset = await this.service.getById(parseAssetId(String(req.params.id)), {
      includeFinancials: canViewFinancials(req),
    });
    sendSuccess(res, toPublicJson(asset), { requestId: getRequestId(req) });
  });

  updateMetadata = asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as UpdateBody;
    const includeFinancials = canViewFinancials(req);
    if (body.purchaseCost !== undefined && !includeFinancials) {
      throw new AppError(ErrorCodes.FORBIDDEN, "Missing permission to record asset purchase cost", 403);
    }
    const asset = await this.service.updateMetadata(
      parseAssetId(String(req.params.id)),
      body,
      { actorUserId: req.principal?.userId, requestId: getRequestId(req) },
      { includeFinancials },
    );
    sendSuccess(res, toPublicJson(asset), { requestId: getRequestId(req) });
  });

  retire = asyncHandler(async (req: Request, res: Response) => {
    const asset = await this.service.retire(
      parseAssetId(String(req.params.id)),
      {
        actorUserId: req.principal?.userId,
        requestId: getRequestId(req),
      },
      { includeFinancials: canViewFinancials(req) },
    );
    sendSuccess(res, toPublicJson(asset), { requestId: getRequestId(req) });
  });

  changeStatus = asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as ChangeStatusBody;
    const asset = await this.service.changeStatus(
      parseAssetId(String(req.params.id)),
      body,
      { actorUserId: req.principal?.userId, requestId: getRequestId(req) },
      { includeFinancials: canViewFinancials(req) },
    );
    sendSuccess(res, toPublicJson(asset), { requestId: getRequestId(req) });
  });

  statusHistory = asyncHandler(async (req: Request, res: Response) => {
    const rows = await this.service.listStatusChanges(parseAssetId(String(req.params.id)));
    sendSuccess(res, toPublicJson(rows), { requestId: getRequestId(req) });
  });

  history = asyncHandler(async (req: Request, res: Response) => {
    const rows = await this.service.getHistory(parseAssetId(String(req.params.id)));
    sendSuccess(res, toPublicJson(rows), { requestId: getRequestId(req) });
  });
}
