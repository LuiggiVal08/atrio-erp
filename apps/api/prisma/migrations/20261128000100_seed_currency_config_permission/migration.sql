INSERT INTO "permissions" ("id", "code", "name", "module", "action", "created_at")
VALUES (
  gen_random_uuid(),
  'localization:currency-rate:update',
  'Edit currency rates and configuration',
  'localization',
  'update',
  CURRENT_TIMESTAMP
)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id", "created_at")
SELECT r."id", p."id", CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."name" = 'Admin'
  AND p."code" = 'localization:currency-rate:update'
ON CONFLICT DO NOTHING;
