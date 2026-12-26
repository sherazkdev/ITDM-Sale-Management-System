import { Router } from "express";
import { AppError } from "../../shared/errors/app-error.js";
import { ErrorCodes } from "../../shared/errors/error-codes.js";
import { asyncHandler } from "../../shared/http/async-handler.js";
import { validateBody } from "../../shared/http/validate.js";
import { createAuthenticate, requirePermission } from "../../shared/middleware/auth.middleware.js";
import { PermissionKeys } from "../../shared/auth/permissions.js";
import {
  createPurchaseOrderSchema,
  purchaseOrderLineSchema,
  updatePurchaseOrderLineSchema,
  updatePurchaseOrderSchema,
} from "./purchase-order.schema.js";
import type { PurchaseOrderController } from "./purchase-order.controller.js";
import type { InvoiceController } from "../invoices/invoice.controller.js";
import type { AuthService } from "../auth/auth.service.js";

export function createPurchaseOrderRouter(deps: {
  purchaseOrderController: PurchaseOrderController;
  invoiceController: InvoiceController;
  authService: AuthService;
  orderType?: "PO" | "LVO";
}): Router {
  const router = Router();
  const authenticate = createAuthenticate(deps.authService);

  router.use(authenticate);
  router.use(asyncHandler(async (req, _res, next) => {
    const expected = deps.orderType ?? "PO";
    const required = req.method === "GET" ? PermissionKeys.purchaseOrdersRead : PermissionKeys.purchaseOrdersManage;
    if ((expected === "LVO" || (req.method === "POST" && req.path === "/")) && !req.principal?.permissions.has(required)) {
      throw new AppError(ErrorCodes.FORBIDDEN, "Order permission required", 403);
    }
    if (req.method === "POST" && req.path === "/" && (req.body as { orderType?: unknown } | undefined)?.orderType !== expected) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, `This workflow requires orderType ${expected}`, 422);
    }
    if (expected === "LVO") {
      if (req.path === "/" && req.method === "GET") req.query.orderType = "LVO";
      const id = /^\/(\d+)(?:\/|$)/.exec(req.path)?.[1];
      if (id) await deps.purchaseOrderController.assertType(BigInt(id), expected);
    }
    next();
  }));
  router.get("/", requirePermission(PermissionKeys.purchaseOrdersRead), deps.purchaseOrderController.list);
  router.post(
    "/",
    requirePermission(PermissionKeys.purchaseOrdersManage),
    validateBody(createPurchaseOrderSchema),
    deps.purchaseOrderController.create,
  );
  router.get(
    "/by-number/:poNumber",
    requirePermission(PermissionKeys.purchaseOrdersRead),
    asyncHandler(async (req, _res, next) => {
      if (deps.orderType === "LVO") await deps.purchaseOrderController.assertNumberType(String(req.params.poNumber), "LVO");
      next();
    }),
    deps.purchaseOrderController.getByNumber,
  );
  router.get(
    "/:id/invoices",
    requirePermission(PermissionKeys.invoicesRead),
    deps.invoiceController.listForPo,
  );
  router.get(
    "/:id",
    requirePermission(PermissionKeys.purchaseOrdersRead),
    deps.purchaseOrderController.getById,
  );
  router.patch(
    "/:id",
    requirePermission(PermissionKeys.purchaseOrdersManage),
    validateBody(updatePurchaseOrderSchema),
    deps.purchaseOrderController.update,
  );
  router.delete("/:id", requirePermission(PermissionKeys.purchaseOrdersManage), deps.purchaseOrderController.deleteOrder);
  router.post(
    "/:id/lines",
    requirePermission(PermissionKeys.purchaseOrdersManage),
    validateBody(purchaseOrderLineSchema),
    deps.purchaseOrderController.addLine,
  );
  router.delete(
    "/:id/lines/:lineId",
    requirePermission(PermissionKeys.purchaseOrdersManage),
    deps.purchaseOrderController.removeLine,
  );
  router.patch(
    "/:id/lines/:lineId",
    requirePermission(PermissionKeys.purchaseOrdersManage),
    validateBody(updatePurchaseOrderLineSchema),
    deps.purchaseOrderController.updateLine,
  );
  router.post(
    "/:id/submit",
    requirePermission(PermissionKeys.purchaseOrdersManage),
    deps.purchaseOrderController.submit,
  );
  router.post(
    "/:id/approve",
    requirePermission(PermissionKeys.purchaseOrdersManage),
    deps.purchaseOrderController.approve,
  );
  router.post(
    "/:id/cancel",
    requirePermission(PermissionKeys.purchaseOrdersManage),
    deps.purchaseOrderController.cancel,
  );
  return router;
}
