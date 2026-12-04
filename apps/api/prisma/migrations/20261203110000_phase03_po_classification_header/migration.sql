-- Phase 03: LVO / PO classification and order-document header fields.
-- Policy: LVO strictly below USD 2,000; PO at USD 2,000 and above, computed from the saved line total.
-- Non-USD orders are classified only when a MANUAL FX rate is recorded (no live FX).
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

-- Deterministic backfill for existing USD orders only (no FX assumed for other currencies).
UPDATE "purchase_orders"
SET "usd_equivalent_amount" = "total_amount",
    "order_type" = CASE WHEN "total_amount" < 2000 THEN 'LVO' ELSE 'PO' END
WHERE UPPER("currency") = 'USD';
