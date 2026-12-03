ALTER TABLE "partner_payment_currencies"
  ADD COLUMN IF NOT EXISTS "settlement_currency" VARCHAR(8) NOT NULL DEFAULT '';

UPDATE "partner_payment_currencies" AS ppc
SET "settlement_currency" = ppc."currency"
WHERE ppc."settlement_currency" = ''
  AND ppc."settlement_mode" = 'SAME_AS_INVOICE';

UPDATE "partner_payment_currencies" AS ppc
SET "settlement_currency" = CASE WHEN t."base_currency" = 'VED' THEN 'VES' ELSE t."base_currency" END
FROM "tenants" AS t
WHERE t."id" = ppc."tenant_id"
  AND ppc."settlement_currency" = ''
  AND ppc."settlement_mode" = 'BASE_CURRENCY'
  AND t."base_currency" IS NOT NULL;

DROP INDEX IF EXISTS "partner_payment_currencies_partner_id_currency_key";

CREATE UNIQUE INDEX IF NOT EXISTS "partner_payment_currencies_partner_id_currency_settlement_currency_key"
  ON "partner_payment_currencies" ("partner_id", "currency", "settlement_currency");
