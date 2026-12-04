-- Phase 05: quarterly (calendar-month) maintenance schedules tied to a PO and/or contract.
ALTER TABLE "maintenance_records" ADD COLUMN "purchase_order_id" BIGINT,
ADD COLUMN "schedule_due_date" DATE,
ADD COLUMN "schedule_id" BIGINT;

CREATE TABLE "maintenance_schedules" (
    "schedule_id" BIGSERIAL NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "purchase_order_id" BIGINT,
    "contract_id" BIGINT,
    "vendor_id" BIGINT,
    "anchor_date" DATE NOT NULL,
    "interval_months" INTEGER NOT NULL DEFAULT 3,
    "completed_periods" INTEGER NOT NULL DEFAULT 0,
    "next_due_date" DATE NOT NULL,
    "last_completed_date" DATE,
    "end_date" DATE,
    "status" VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    "reminder_lead_days" INTEGER NOT NULL DEFAULT 14,
    "notes" TEXT,
    "created_by_user_id" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "maintenance_schedules_pkey" PRIMARY KEY ("schedule_id"),
    CONSTRAINT "maintenance_schedules_parent_check" CHECK ("purchase_order_id" IS NOT NULL OR "contract_id" IS NOT NULL),
    CONSTRAINT "maintenance_schedules_interval_check" CHECK ("interval_months" BETWEEN 1 AND 24),
    CONSTRAINT "maintenance_schedules_periods_check" CHECK ("completed_periods" >= 0),
    CONSTRAINT "maintenance_schedules_lead_check" CHECK ("reminder_lead_days" BETWEEN 0 AND 90),
    CONSTRAINT "maintenance_schedules_status_check" CHECK ("status" IN ('ACTIVE', 'PAUSED', 'ENDED'))
);

CREATE INDEX "maintenance_schedules_purchase_order_id_idx" ON "maintenance_schedules"("purchase_order_id");
CREATE INDEX "maintenance_schedules_contract_id_idx" ON "maintenance_schedules"("contract_id");
CREATE INDEX "maintenance_schedules_status_next_due_date_idx" ON "maintenance_schedules"("status", "next_due_date");
CREATE INDEX "maintenance_records_purchase_order_id_idx" ON "maintenance_records"("purchase_order_id");
CREATE UNIQUE INDEX "maintenance_records_schedule_id_schedule_due_date_key" ON "maintenance_records"("schedule_id", "schedule_due_date");

ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("purchase_order_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "maintenance_schedules"("schedule_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("purchase_order_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("contract_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("vendor_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;
