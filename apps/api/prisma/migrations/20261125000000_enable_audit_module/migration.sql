UPDATE "tenants"
SET "enabled_modules" = array_append("enabled_modules", 'audit')
WHERE cardinality("enabled_modules") > 0
  AND NOT ('audit' = ANY("enabled_modules"));
