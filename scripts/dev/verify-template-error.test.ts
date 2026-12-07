import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type { AppEnv } from "../../apps/api/src/shared/config/env.js";
import { AssetMovementOfficialExportService } from "../../apps/api/src/modules/asset-movements/asset-movement-official-export.js";

for (const documentType of ["ISSUANCE", "RETURN"]) {
  test(`${documentType}: missing template is actionable and does not disclose the server path`, async () => {
    const missing = `D:/private-template-test-${randomUUID()}.xlsx`;
    const db = { assetMovementDocument: { findUnique: async () => ({ documentType }) } } as unknown as PrismaClient;
    const env = { ITDMS_ISSUANCE_TEMPLATE_PATH: missing, ITDMS_RETURN_TEMPLATE_PATH: missing } as AppEnv;
    await assert.rejects(new AssetMovementOfficialExportService(db, env).generateWorkbook(1n), error => {
      assert.equal((error as { statusCode: number }).statusCode, 404);
      assert.match((error as Error).message, /Contact your administrator/);
      assert.ok(!(error as Error).message.includes(missing));
      return true;
    });
  });
}
