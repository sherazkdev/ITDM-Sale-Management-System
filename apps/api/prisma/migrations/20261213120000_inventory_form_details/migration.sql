ALTER TABLE "asset_movement_documents" ADD COLUMN "location" VARCHAR(255);

ALTER TABLE "non_asset_stock_movements"
  ADD COLUMN "location" VARCHAR(255),
  ADD COLUMN "condition_notes" TEXT;
