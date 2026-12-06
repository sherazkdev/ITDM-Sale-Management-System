-- OPERATOR APPROVAL REQUIRED. Do not run before the documented preflight/backup/rehearsal gates.
-- Only for a fully UNAPPLIED phase03 migration, with ALL its added columns/indexes absent.
-- Same schema as the recorded migration, intentionally NO historical order classification.
-- Preserves legacy order_type = NULL until a verified mapping is separately approved.
-- Stop on any conflict; never add IF NOT EXISTS to conceal a partial deployment.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
ALTER TABLE "vendors" ADD COLUMN "supplier_code" VARCHAR(64);

ALTER TABLE "purchase_orders" ADD COLUMN "delivery_contact" VARCHAR(255),
ADD COLUMN "delivery_location" VARCHAR(255),
ADD COLUMN "fx_rate_date" DATE,
ADD COLUMN "fx_rate_source" VARCHAR(255),
ADD COLUMN "fx_rate_to_usd" DECIMAL(18,8),
ADD COLUMN "order_type" VARCHAR(16),
ADD COLUMN "quotation_date" DATE,
ADD COLUMN "quotation_reference" VARCHAR(128),
ADD COLUMN "subject" VARCHAR(255),
ADD COLUMN "terms_notes" TEXT,
ADD COLUMN "usd_equivalent_amount" DECIMAL(18,2);

ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_order_type_check"
  CHECK ("order_type" IS NULL OR "order_type" IN ('LVO', 'PO'));
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_fx_rate_positive_check"
  CHECK ("fx_rate_to_usd" IS NULL OR "fx_rate_to_usd" > 0);

ALTER TABLE "purchase_order_lines" ADD COLUMN "unit_of_measure" VARCHAR(32);

CREATE INDEX "purchase_orders_order_type_idx" ON "purchase_orders"("order_type");

COMMIT;
-- Record this as applied ONLY after verifying schema equivalence and unchanged historical data.
-- See docs/acceptance/LIVE_RETEST_AND_RELEASE_CHECKLIST.md for the gated resolve procedure.
