ALTER TABLE "payment_methods"
  ADD COLUMN IF NOT EXISTS "is_system" BOOLEAN NOT NULL DEFAULT false;

WITH ranked AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY tenant_id
      ORDER BY
        CASE
          WHEN lower(name) = 'efectivo' THEN 0
          WHEN lower(name) LIKE 'efectivo%' THEN 1
          WHEN lower(type) = 'cash' THEN 2
          ELSE 3
        END,
        CASE WHEN upper(currency) = 'VES' THEN 0 ELSE 1 END,
        created_at
    ) AS position
  FROM payment_methods
  WHERE lower(type) = 'cash'
     OR lower(name) LIKE 'efectivo%'
), canonical AS (
  SELECT id
  FROM ranked
  WHERE position = 1
)
UPDATE payment_methods pm
SET
  name = 'Efectivo',
  type = 'cash',
  destination_type = 'CASH_DRAWER',
  commission_rate = 0,
  default_account_id = NULL,
  default_wallet_id = NULL,
  is_active = true,
  is_system = true
FROM canonical
WHERE pm.id = canonical.id
  AND NOT EXISTS (
    SELECT 1
    FROM payment_methods other
    WHERE other.tenant_id = pm.tenant_id
      AND other.id <> pm.id
      AND lower(other.name) = 'efectivo'
  );

UPDATE payment_methods pm
SET
  is_active = false,
  is_system = false
WHERE (lower(type) = 'cash' OR lower(name) LIKE 'efectivo%')
  AND pm.is_system = false;
