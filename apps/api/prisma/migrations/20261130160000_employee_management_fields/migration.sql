ALTER TABLE "employees"
  ADD COLUMN "cnic_number" VARCHAR(13),
  ADD COLUMN "official_phone" VARCHAR(64),
  ADD COLUMN "official_email" VARCHAR(255),
  ADD COLUMN "personal_phone" VARCHAR(64),
  ADD COLUMN "personal_email" VARCHAR(255),
  ADD COLUMN "joining_date" DATE;

UPDATE "employees"
SET
  "official_phone" = "contact_number",
  "official_email" = "email";

CREATE UNIQUE INDEX "employees_cnic_number_key"
  ON "employees"("cnic_number");

ALTER TABLE "employees"
  ADD CONSTRAINT "employees_official_phone_legacy_sync_check"
    CHECK ("contact_number" IS NOT DISTINCT FROM "official_phone"),
  ADD CONSTRAINT "employees_official_email_legacy_sync_check"
    CHECK ("email" IS NOT DISTINCT FROM "official_email");
