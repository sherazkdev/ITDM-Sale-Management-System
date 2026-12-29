-- Keep existing order foreign keys and allow an explicit external SO reference.
ALTER TABLE "invoices"
  ALTER COLUMN "purchase_order_id" DROP NOT NULL,
  ADD COLUMN "service_order_number" VARCHAR(64),
  ADD COLUMN "plant" VARCHAR(4),
  ADD COLUMN "account_assignment_category" VARCHAR(128),
  ADD COLUMN "gl_account_or_cost_center" VARCHAR(128),
  ADD COLUMN "order_network" VARCHAR(128),
  ADD COLUMN "on_hold" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "remarks" TEXT,
  ADD CONSTRAINT "invoices_order_reference_check" CHECK (
    ("purchase_order_id" IS NOT NULL AND "service_order_number" IS NULL)
    OR ("purchase_order_id" IS NULL AND NULLIF(BTRIM("service_order_number"), '') IS NOT NULL)
  ),
  ADD CONSTRAINT "invoices_plant_check" CHECK ("plant" IN ('P001', 'P002'));
