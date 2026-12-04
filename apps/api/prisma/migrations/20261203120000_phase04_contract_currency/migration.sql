-- Phase 04: contract currency (nullable for legacy rows — never guessed).
ALTER TABLE "contracts" ADD COLUMN "currency" CHAR(3);

-- Backfill ONLY when every linked PO uses one single currency (unambiguous).
UPDATE "contracts" c
SET "currency" = sub.currency
FROM (
  SELECT "contract_id", MIN(UPPER("currency")) AS currency
  FROM "purchase_orders"
  WHERE "contract_id" IS NOT NULL
  GROUP BY "contract_id"
  HAVING COUNT(DISTINCT UPPER("currency")) = 1
) sub
WHERE c."contract_id" = sub."contract_id" AND c."currency" IS NULL;
