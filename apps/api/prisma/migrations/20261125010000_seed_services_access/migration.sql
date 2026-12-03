INSERT INTO "permissions" ("id", "code", "name", "module", "action", "created_at")
VALUES
  (gen_random_uuid(), 'services:service:create', 'Create service', 'services', 'create', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'services:service:read', 'View services', 'services', 'read', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'services:service:update', 'Edit service', 'services', 'update', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'services:service:delete', 'Delete service', 'services', 'delete', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'services:bill:create', 'Create service bill', 'services', 'create', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'services:bill:read', 'View service bills', 'services', 'read', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'services:bill:pay', 'Pay service bills', 'services', 'update', CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id", "created_at")
SELECT r."id", p."id", CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."name" = 'Admin'
  AND p."code" LIKE 'services:%'
ON CONFLICT DO NOTHING;

UPDATE "tenants"
SET "enabled_modules" = CASE
  WHEN "enabled_modules" IS NULL THEN ARRAY['services']::TEXT[]
  ELSE "enabled_modules" || ARRAY['services']::TEXT[]
END
WHERE NOT COALESCE('services' = ANY("enabled_modules"), false);
