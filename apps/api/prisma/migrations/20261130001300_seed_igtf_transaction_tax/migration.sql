INSERT INTO localization_taxes (
  id,
  tenant_id,
  name,
  rate,
  type,
  country,
  is_active,
  created_at,
  updated_at
)
SELECT
  gen_random_uuid(),
  t.id,
  'IGTF 3%',
  3,
  'TRANSACTION_TAX',
  'VE',
  true,
  now(),
  now()
FROM tenants t
WHERE t.id = '188a33c7-a5f4-438d-8db5-468c2175c044'
  AND NOT EXISTS (
    SELECT 1
    FROM localization_taxes lt
    WHERE lt.tenant_id = t.id
      AND lt.country = 'VE'
      AND (lt.name ILIKE '%IGTF%' OR lt.type ILIKE '%IGTF%')
  );
