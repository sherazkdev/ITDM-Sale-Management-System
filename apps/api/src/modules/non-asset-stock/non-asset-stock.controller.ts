import type { Request, Response } from "express";
import type { z } from "zod";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { asyncHandler } from "../../shared/http/async-handler.js";
import { parseListPagination } from "../../shared/http/parse-list-query.js";
import type { UpdateStockForm } from "./non-asset-stock.schema.js";
import { paginationMeta } from "../../shared/http/pagination.schema.js";
import { sendSuccess } from "../../shared/http/response.js";
import { getRequestId } from "../../shared/middleware/request-id.js";
import { toPublicJson } from "../../shared/json/serialize.js";
import {
  createNonAssetStockItemSchema,
  listNonAssetStockMovementsQuerySchema,
  listNonAssetStockQuerySchema,
  nonAssetStockMovementBodySchema,
  nonAssetStockQuantityBodySchema,
  updateNonAssetStockItemSchema,
} from "./non-asset-stock.schema.js";
import type { NonAssetStockService } from "./non-asset-stock.service.js";
import { canViewAssetPurchaseCosts } from "../../shared/auth/finance-access.js";

type CreateBody = z.infer<typeof createNonAssetStockItemSchema>;
type UpdateBody = z.infer<typeof updateNonAssetStockItemSchema>;

function canViewCost(req: Request, purchaseCost?: CreateBody["purchaseCost"]) {
  const allowed = req.principal ? canViewAssetPurchaseCosts(req.principal.permissions) : false;
  if (!allowed && purchaseCost !== undefined) {
    throw new AppError(ErrorCodes.FORBIDDEN, "Missing permission to record asset purchase cost", 403);
  }
  return allowed;
}

function parseId(raw: string): bigint {
  if (!/^\d+$/.test(raw)) {
    throw new AppError(ErrorCodes.BAD_REQUEST, "Invalid stock item id", 400);
  }
  return BigInt(raw);
}

export class NonAssetStockController {
  constructor(private readonly service: NonAssetStockService) {}

  create = asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as CreateBody;
    const includeFinancials = canViewCost(req, body.purchaseCost);
    const item = await this.service.register(
      {
        ...body,
        categoryId: body.categoryId ? BigInt(body.categoryId) : undefined,
        purchaseOrderId: body.purchaseOrderId ? BigInt(body.purchaseOrderId) : undefined,
      },
      { actorUserId: req.principal?.userId, requestId: getRequestId(req) },
      includeFinancials,
    );
    sendSuccess(res, toPublicJson(item), { requestId: getRequestId(req) }, 201);
  });

  list = asyncHandler(async (req: Request, res: Response) => {
    const q = listNonAssetStockQuerySchema.parse(req.query);
    const result = await this.service.list(
      { page: q.page, pageSize: q.pageSize, sortBy: q.sortBy, sortDir: q.sortDir ?? "asc" },
      {
        search: q.search,
        categoryId: q.categoryId ? BigInt(q.categoryId) : undefined,
        unitOfMeasure: q.unitOfMeasure,
        outstandingForEmployeeId: q.outstandingForEmployeeId
          ? BigInt(q.outstandingForEmployeeId)
          : undefined,
      },
      canViewCost(req),
    );
    sendSuccess(res, toPublicJson(result.items), {
      requestId: getRequestId(req),
      ...paginationMeta(q.page, q.pageSize, result.total),
    });
  });

  getById = asyncHandler(async (req: Request, res: Response) => {
    const item = await this.service.getById(parseId(String(req.params.id)), canViewCost(req));
    sendSuccess(res, toPublicJson(item), { requestId: getRequestId(req) });
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as UpdateBody;
    const includeFinancials = canViewCost(req, body.purchaseCost);
    const item = await this.service.updateMetadata(parseId(String(req.params.id)), body, {
      actorUserId: req.principal?.userId,
      requestId: getRequestId(req),
    }, includeFinancials);
    sendSuccess(res, toPublicJson(item), { requestId: getRequestId(req) });
  });

  listMovements = asyncHandler(async (req: Request, res: Response) => {
    const id = parseId(String(req.params.id));
    const q = listNonAssetStockMovementsQuerySchema.parse(req.query);
    const result = await this.service.movementsService.listForStockItem(
      id,
      { page: q.page, pageSize: q.pageSize, sortDir: "desc" },
      q.employeeId ? BigInt(q.employeeId) : undefined,
    );
    sendSuccess(res, toPublicJson(result.items), {
      requestId: getRequestId(req),
      ...paginationMeta(q.page, q.pageSize, result.total),
    });
  });

  getMovement = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.service.movementsService.getMovement(
      parseId(String(req.params.id)),
      parseId(String(req.params.movementId)),
    );
    sendSuccess(res, toPublicJson(result), { requestId: getRequestId(req) });
  });

  listForms = asyncHandler(async (req, res) => {
    const query = parseListPagination(req, { sortDir: "desc" });
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    const result = await this.service.movementsService.listForms(query, search);
    sendSuccess(res, toPublicJson(result.items), { requestId: getRequestId(req), ...paginationMeta(query.page, query.pageSize, result.total) });
  });

  updateForm = asyncHandler(async (req, res) => {
    await this.service.movementsService.updateForm(parseId(String(req.params.id)), parseId(String(req.params.movementId)),
      req.body as UpdateStockForm, { actorUserId: req.principal?.userId, requestId: getRequestId(req) });
    sendSuccess(res, { updated: true }, { requestId: getRequestId(req) });
  });

  deleteForm = asyncHandler(async (req, res) => {
    await this.service.movementsService.deleteForm(parseId(String(req.params.id)), parseId(String(req.params.movementId)),
      { actorUserId: req.principal?.userId, requestId: getRequestId(req) });
    sendSuccess(res, { deleted: true }, { requestId: getRequestId(req) });
  });

  issue = asyncHandler(async (req: Request, res: Response) => {
    const id = parseId(String(req.params.id));
    const body = nonAssetStockMovementBodySchema.parse(req.body);
    const result = await this.service.movementsService.issue(
      id,
      {
        quantity: body.quantity,
        employeeId: body.employeeId ? BigInt(body.employeeId) : undefined,
        department: body.department,
        referenceReason: body.referenceReason,
        location: body.location,
        conditionNotes: body.conditionNotes,
        idempotencyKey: body.idempotencyKey,
      },
      { actorUserId: req.principal?.userId, requestId: getRequestId(req) },
    );
    sendSuccess(res, toPublicJson(result), { requestId: getRequestId(req) }, 201);
  });

  returnStock = asyncHandler(async (req: Request, res: Response) => {
    const id = parseId(String(req.params.id));
    const body = nonAssetStockMovementBodySchema.parse(req.body);
    const result = await this.service.movementsService.returnStock(
      id,
      {
        quantity: body.quantity,
        employeeId: body.employeeId ? BigInt(body.employeeId) : undefined,
        department: body.department,
        referenceReason: body.referenceReason,
        location: body.location,
        conditionNotes: body.conditionNotes,
        idempotencyKey: body.idempotencyKey,
      },
      { actorUserId: req.principal?.userId, requestId: getRequestId(req) },
    );
    sendSuccess(res, toPublicJson(result), { requestId: getRequestId(req) }, 201);
  });

  replenish = asyncHandler(async (req: Request, res: Response) => {
    const id = parseId(String(req.params.id));
    const body = nonAssetStockQuantityBodySchema.parse(req.body);
    const result = await this.service.movementsService.replenish(
      id,
      body,
      { actorUserId: req.principal?.userId, requestId: getRequestId(req) },
    );
    sendSuccess(res, toPublicJson(result), { requestId: getRequestId(req) }, 201);
  });

  writeOff = asyncHandler(async (req: Request, res: Response) => {
    const id = parseId(String(req.params.id));
    const body = nonAssetStockQuantityBodySchema.parse(req.body);
    const result = await this.service.movementsService.writeOff(
      id,
      body,
      { actorUserId: req.principal?.userId, requestId: getRequestId(req) },
    );
    sendSuccess(res, toPublicJson(result), { requestId: getRequestId(req) }, 201);
  });
}
