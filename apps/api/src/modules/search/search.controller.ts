import type { Request, Response } from "express";
import { asyncHandler } from "../../shared/http/async-handler.js";
import { sendSuccess } from "../../shared/http/response.js";
import { getRequestId } from "../../shared/middleware/request-id.js";
import { toPublicJson } from "../../shared/json/serialize.js";
import type { SearchService } from "./search.service.js";

import { z } from "zod";
import { searchScopes } from "./global-search.js";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";

export class SearchController {
  constructor(private readonly service: SearchService) {}

  global = asyncHandler(async (req: Request, res: Response) => {
    const query = z.object({ search: z.string().trim().max(100).default(""), scope: z.enum(searchScopes).default("all"), page: z.coerce.number().int().min(1).max(10000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).safeParse(req.query);
    if (!query.success) throw new AppError(ErrorCodes.VALIDATION_ERROR, "Use a valid search scope, up to 100 characters, and a page size of 1?50", 422);
    const result = await this.service.search(query.data, req.principal?.permissions ?? new Set());
    sendSuccess(res, result.items, { requestId: getRequestId(req), page: result.page, pageSize: result.pageSize, total: result.total });
  });

  byPoNumber = asyncHandler(async (req: Request, res: Response) => {
    const poNumber = String(req.params.poNumber);
    const result = await this.service.byPurchaseOrderNumber(
      poNumber,
      req.principal?.permissions,
    );
    sendSuccess(res, toPublicJson(result), { requestId: getRequestId(req) });
  });
}
