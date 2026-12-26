ALTER TABLE "employees"
  ADD COLUMN "position_package" VARCHAR(12),
  ADD COLUMN "date_of_birth" DATE,
  ADD COLUMN "gender" TEXT,
  ADD COLUMN "address" TEXT,
  ADD CONSTRAINT "employees_position_package_check"
    CHECK ("position_package" IN ('Approved', 'Not Approved'));
