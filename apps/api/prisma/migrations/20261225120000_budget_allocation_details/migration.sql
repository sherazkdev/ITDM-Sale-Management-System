ALTER TABLE "budget_allocations"
  ADD COLUMN "budget_head" VARCHAR(128),
  ADD COLUMN "allocate_for" VARCHAR(255),
  ADD COLUMN "pkr_per_usd" DECIMAL(18,8),
  ADD COLUMN "pln_per_usd" DECIMAL(18,8),
  ADD CONSTRAINT "budget_allocations_positive_display_rates"
    CHECK (("pkr_per_usd" IS NULL OR "pkr_per_usd" > 0) AND ("pln_per_usd" IS NULL OR "pln_per_usd" > 0));
