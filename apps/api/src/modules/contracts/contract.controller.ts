import type { Request, Response } from "express";
import type { z } from "zod";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { asyncHandler } from "../../shared/http/async-handler.js";
import { paginationMeta } from "../../shared/http/pagination.schema.js";
import { parseListPagination } from "../../shared/http/parse-list-query.js";
import { sendSuccess } from "../../shared/http/response.js";
import { getRequestId } from "../../shared/middleware/request-id.js";
import { toPublicJson } from "../../shared/json/serialize.js";
import { createContractSchema, updateContractSchema } from "./contract.schema.js";
import type { ContractService } from "./contract.service.js";

type CreateBody = z.infer<typeof createContractSchema>;
type UpdateBody = z.infer<typeof updateContractSchema>;

function parseId(raw: string): bigint {
  if (!/^\d+$/.test(raw)) {
    throw new AppError(ErrorCodes.BAD_REQUEST, "Invalid contract id", 400);
  }
  return BigInt(raw);
}

export class ContractController {
  constructor(private readonly service: ContractService) {}

  create = asyncHandler(async (req: Request, res: Response) => {
    const row = await this.service.create(req.body as CreateBody, {
      actorUserId: req.principal?.userId,
      requestId: getRequestId(req),
    });
    sendSuccess(res, toPublicJson(row), { requestId: getRequestId(req) }, 201);
  });

  list = asyncHandler(async (req: Request, res: Response) => {
    const pagination = parseListPagination(req, { sortDir: "asc" });
    const vendorId =
      typeof req.query.vendorId === "string" && /^\d+$/.test(req.query.vendorId)
        ? BigInt(req.query.vendorId)
        : undefined;
    const expiringBefore =
      typeof req.query.before === "string" ? req.query.before : undefined;
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : undefined;
    const result = await this.service.list(pagination, { vendorId, expiringBefore, search });
    sendSuccess(res, toPublicJson(result.items), {
      requestId: getRequestId(req),
      ...paginationMeta(pagination.page, pagination.pageSize, result.total),
    });
  });

  getById = asyncHandler(async (req: Request, res: Response) => {
    const row = await this.service.getById(parseId(String(req.params.id)));
    sendSuccess(res, toPublicJson(row), { requestId: getRequestId(req) });
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const row = await this.service.update(parseId(String(req.params.id)), req.body as UpdateBody, {
      actorUserId: req.principal?.userId,
      requestId: getRequestId(req),
    });
    sendSuccess(res, toPublicJson(row), { requestId: getRequestId(req) });
  });

  financialSummary = asyncHandler(async (req: Request, res: Response) => {
    const summary = await this.service.getFinancialSummary(parseId(String(req.params.id)));
    sendSuccess(res, toPublicJson(summary), { requestId: getRequestId(req) });
  });

  listPurchaseOrders = asyncHandler(async (req: Request, res: Response) => {
    const rows = await this.service.listPurchaseOrders(parseId(String(req.params.id)));
    sendSuccess(res, toPublicJson(rows), { requestId: getRequestId(req) });
  });
}
