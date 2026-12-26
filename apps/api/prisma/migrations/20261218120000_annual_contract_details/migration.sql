ALTER TABLE "contracts"
  ADD COLUMN "plant" VARCHAR(4),
  ADD COLUMN "budget_head" VARCHAR(128),
  ADD COLUMN "account_assignment_category" VARCHAR(128),
  ADD COLUMN "department_id" BIGINT,
  ADD COLUMN "end_user_id" BIGINT,
  ADD CONSTRAINT "contracts_plant_check" CHECK ("plant" IN ('P001', 'P002')),
  ADD CONSTRAINT "contracts_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("department_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "contracts_end_user_id_fkey" FOREIGN KEY ("end_user_id") REFERENCES "employees"("employee_id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "contracts_department_id_idx" ON "contracts"("department_id");
CREATE INDEX "contracts_end_user_id_idx" ON "contracts"("end_user_id");
