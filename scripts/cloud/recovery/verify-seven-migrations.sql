-- Read-only post-migration checks. Run before any application/job writes resume.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '30s';
SELECT current_database() AS database, current_setting('server_version') AS server_version;
SELECT count(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied,
       count(*) FILTER (WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS unfinished
FROM public._prisma_migrations;
-- Expected applied=21, unfinished=0. Check all names/checksums with inspect-migration-readiness.mjs too.
SELECT count(*) AS employee_contact_backfill_mismatches
FROM public.employees
WHERE official_phone IS DISTINCT FROM contact_number OR official_email IS DISTINCT FROM email;
-- Expected zero; legacy types were absent before these seven migrations.
SELECT count(*) AS unexpectedly_classified_historical_orders
FROM public.purchase_orders WHERE order_type IS NOT NULL OR usd_equivalent_amount IS NOT NULL;
SELECT count(*) AS contract_currency_backfill_mismatches
FROM public.contracts c
LEFT JOIN (
  SELECT contract_id, MIN(UPPER(currency)) AS currency
  FROM public.purchase_orders WHERE contract_id IS NOT NULL
  GROUP BY contract_id HAVING count(DISTINCT UPPER(currency)) = 1
) expected ON c.contract_id = expected.contract_id
WHERE c.currency IS DISTINCT FROM expected.currency;
SELECT count(*) AS invalid_order_currencies
FROM public.purchase_orders WHERE btrim(currency) !~ '^[A-Za-z]{3}$';
SELECT count(*) AS unvalidated_constraints FROM pg_constraint
WHERE connamespace = 'public'::regnamespace AND NOT convalidated;
SELECT extname, extversion FROM pg_extension WHERE extname = 'pg_trgm';
SELECT count(*) AS new_maintenance_schedules FROM public.maintenance_schedules;
-- Schedules should be empty before user actions; preserved original-field fingerprints are the data gate.
ROLLBACK;
