import { Router } from "express";
import { validateBody } from "../../shared/http/validate.js";
import { createAuthenticate, requirePermission } from "../../shared/middleware/auth.middleware.js";
import { PermissionKeys } from "../../shared/auth/permissions.js";
import { issueAssetsSchema, returnAssetsSchema, updateAssetFormSchema } from "./asset-movement.schema.js";
import type { AssetMovementController } from "./asset-movement.controller.js";
import type { AuthService } from "../auth/auth.service.js";

export function createAssetMovementRouter(deps: {
  assetMovementController: AssetMovementController;
  authService: AuthService;
}): Router {
  const router = Router();
  const authenticate = createAuthenticate(deps.authService);

  router.post(
    "/asset-issuances",
    authenticate,
    requirePermission(PermissionKeys.assetsIssue),
    validateBody(issueAssetsSchema),
    deps.assetMovementController.issue,
  );
  router.get(
    "/asset-issuances/:documentId",
    authenticate,
    requirePermission(PermissionKeys.assetsRead),
    deps.assetMovementController.getIssuance,
  );
  router.get(
    "/asset-issuances/:documentId/official-xlsx",
    authenticate,
    requirePermission(PermissionKeys.assetsRead),
    deps.assetMovementController.downloadOfficial,
  );
  router.post(
    "/asset-returns",
    authenticate,
    requirePermission(PermissionKeys.assetsReturn),
    validateBody(returnAssetsSchema),
    deps.assetMovementController.returnAssets,
  );
  router.get(
    "/asset-returns/:documentId",
    authenticate,
    requirePermission(PermissionKeys.assetsRead),
    deps.assetMovementController.getReturn,
  );
  router.get(
    "/asset-returns/:documentId/official-xlsx",
    authenticate,
    requirePermission(PermissionKeys.assetsRead),
    deps.assetMovementController.downloadOfficial,
  );
  for (const [path, type, permission] of [
    ["/asset-issuances", "ISSUANCE", PermissionKeys.assetsIssue],
    ["/asset-returns", "RETURN", PermissionKeys.assetsReturn],
  ] as const) {
    router.get(path, authenticate, requirePermission(PermissionKeys.assetsRead), deps.assetMovementController.listForms(type));
    router.patch(`${path}/:documentId`, authenticate, requirePermission(permission),
      validateBody(updateAssetFormSchema), deps.assetMovementController.updateForm(type));
    router.delete(`${path}/:documentId`, authenticate, requirePermission(permission), requirePermission(PermissionKeys.assetsManage),
      deps.assetMovementController.deleteForm(type));
  }
  return router;
}
