ALTER TABLE "purchase_orders"
  ADD COLUMN "expense_type" VARCHAR(5),
  ADD COLUMN "plant" VARCHAR(4),
  ADD COLUMN "pr_number" VARCHAR(64),
  ADD COLUMN "requisitioner_id" BIGINT,
  ADD COLUMN "approved_by" VARCHAR(255),
  ADD COLUMN "gl_account_or_cost_center" VARCHAR(128),
  ADD COLUMN "order_network" VARCHAR(128),
  ADD CONSTRAINT "purchase_orders_expense_type_check"
    CHECK ("expense_type" IN ('OPEX', 'CAPEX')),
  ADD CONSTRAINT "purchase_orders_plant_check"
    CHECK ("plant" IN ('P001', 'P002')),
  ADD CONSTRAINT "purchase_orders_requisitioner_id_fkey"
    FOREIGN KEY ("requisitioner_id") REFERENCES "employees"("employee_id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "purchase_orders_requisitioner_id_idx" ON "purchase_orders"("requisitioner_id");
