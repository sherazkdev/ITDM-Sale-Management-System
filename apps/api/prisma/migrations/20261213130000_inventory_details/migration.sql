ALTER TABLE "assets"
  ADD COLUMN "item_type" VARCHAR(64),
  ADD COLUMN "make" VARCHAR(128),
  ADD COLUMN "model" VARCHAR(128),
  ADD COLUMN "description" TEXT;

ALTER TABLE "non_asset_stock_items"
  ADD COLUMN "make" VARCHAR(128),
  ADD COLUMN "model" VARCHAR(128),
  ADD COLUMN "item_identifier" VARCHAR(128),
  ADD COLUMN "purchase_date" DATE,
  ADD COLUMN "purchase_cost" DECIMAL(18, 2);
