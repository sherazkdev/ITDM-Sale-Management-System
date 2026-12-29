import { Router, type Request } from "express";
import type { AuthService } from "../auth/auth.service.js";
import { PermissionKeys } from "../../shared/auth/permissions.js";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { asyncHandler } from "../../shared/http/async-handler.js";
import { paginationMeta } from "../../shared/http/pagination.schema.js";
import { parseListPagination } from "../../shared/http/parse-list-query.js";
import { sendSuccess } from "../../shared/http/response.js";
import { validateBody } from "../../shared/http/validate.js";
import { createAuthenticate, requirePermission } from "../../shared/middleware/auth.middleware.js";
import { getRequestId } from "../../shared/middleware/request-id.js";
import { toPublicJson } from "../../shared/json/serialize.js";
import {
  complaintIdSchema, complaintProgressSchema, createComplaintSchema, updateComplaintSchema,
} from "./complaint.schema.js";
import type { ComplaintService } from "./complaint.service.js";

function complaintId(req: Request) {
  const id = complaintIdSchema.safeParse(req.params.id);
  if (!id.success) throw new AppError(ErrorCodes.BAD_REQUEST, "Invalid complaint ID", 400);
  return id.data;
}

function auditContext(req: Request) {
  return { actorUserId: req.principal?.userId, requestId: getRequestId(req) };
}

function includeContact(req: Request) {
  return req.principal?.permissions.has(PermissionKeys.employeesRead) ?? false;
}

export function createComplaintRouter(authService: AuthService, service: ComplaintService) {
  const router = Router();
  router.use(createAuthenticate(authService));
  const read = requirePermission(PermissionKeys.maintenanceRead);
  const write = requirePermission(PermissionKeys.maintenanceManage);

  router.get("/", read, asyncHandler(async (req, res) => {
    const { page, pageSize } = parseListPagination(req, { sortDir: "desc" });
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    const { items, total } = await service.list(page, pageSize, search, includeContact(req));
    sendSuccess(res, toPublicJson(items), { requestId: getRequestId(req), ...paginationMeta(page, pageSize, total) });
  }));
  router.post("/", write, validateBody(createComplaintSchema), asyncHandler(async (req, res) => {
    const row = await service.save(req.body, auditContext(req), includeContact(req));
    sendSuccess(res, toPublicJson(row), { requestId: getRequestId(req) }, 201);
  }));
  router.get("/:id", read, asyncHandler(async (req, res) => {
    const row = await service.get(complaintId(req), includeContact(req));
    sendSuccess(res, toPublicJson(row), { requestId: getRequestId(req) });
  }));
  router.patch("/:id", write, validateBody(updateComplaintSchema), asyncHandler(async (req, res) => {
    const row = await service.save(req.body, auditContext(req), includeContact(req), complaintId(req));
    sendSuccess(res, toPublicJson(row), { requestId: getRequestId(req) });
  }));
  router.post("/:id/progress", write, validateBody(complaintProgressSchema), asyncHandler(async (req, res) => {
    const row = await service.appendProgress(complaintId(req), req.body, auditContext(req));
    sendSuccess(res, toPublicJson(row), { requestId: getRequestId(req) }, 201);
  }));
  return router;
}
