UPDATE "tenant_currencies"
SET "is_base" = false
WHERE "is_base" = true;

INSERT INTO "tenant_currencies" (
  "id", "tenant_id", "currency", "is_base", "is_enabled", "display_order", "created_at", "updated_at"
)
SELECT gen_random_uuid(), t."id", t."base_currency", true, true, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "tenants" t
ON CONFLICT ("tenant_id", "currency") DO UPDATE
SET "is_base" = true,
    "is_enabled" = true,
    "display_order" = 0,
    "updated_at" = CURRENT_TIMESTAMP;
