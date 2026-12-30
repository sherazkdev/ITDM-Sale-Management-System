-- Preserve movement history and reserve idempotency keys after deletion.
ALTER TABLE "asset_movement_documents"
  ADD COLUMN "voided_at" TIMESTAMPTZ(6),
  ADD COLUMN "idempotency_key" VARCHAR(128);

CREATE UNIQUE INDEX "asset_movement_documents_idempotency_key_key"
  ON "asset_movement_documents"("idempotency_key");

ALTER TABLE "non_asset_stock_movements" ADD COLUMN "voided_at" TIMESTAMPTZ(6);
