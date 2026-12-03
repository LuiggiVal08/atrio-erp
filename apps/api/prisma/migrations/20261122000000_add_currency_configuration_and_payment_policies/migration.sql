ALTER TABLE "currency_rates" ADD COLUMN IF NOT EXISTS "valid_to" TIMESTAMP(3);

ALTER TABLE "payment_lines"
  ADD COLUMN IF NOT EXISTS "currency_rate_id" UUID,
  ADD COLUMN IF NOT EXISTS "rate_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "igtf_amount" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "igtf_base_amount" DOUBLE PRECISION;

CREATE TABLE IF NOT EXISTS "tenant_currencies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "is_base" BOOLEAN NOT NULL DEFAULT false,
  "is_enabled" BOOLEAN NOT NULL DEFAULT true,
  "display_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tenant_currencies_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "tenant_currencies_tenant_id_currency_key"
  ON "tenant_currencies" ("tenant_id", "currency");
CREATE INDEX IF NOT EXISTS "tenant_currencies_tenant_id_is_enabled_idx"
  ON "tenant_currencies" ("tenant_id", "is_enabled");
CREATE UNIQUE INDEX IF NOT EXISTS "tenant_currencies_one_base_per_tenant"
  ON "tenant_currencies" ("tenant_id") WHERE "is_base" = true;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_currencies_tenant_id_fkey') THEN
    ALTER TABLE "tenant_currencies" ADD CONSTRAINT "tenant_currencies_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "branch_currencies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "is_enabled" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "branch_currencies_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "branch_currencies_branch_id_currency_key"
  ON "branch_currencies" ("branch_id", "currency");
CREATE INDEX IF NOT EXISTS "branch_currencies_tenant_id_branch_id_idx"
  ON "branch_currencies" ("tenant_id", "branch_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'branch_currencies_tenant_id_fkey') THEN
    ALTER TABLE "branch_currencies" ADD CONSTRAINT "branch_currencies_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'branch_currencies_branch_id_fkey') THEN
    ALTER TABLE "branch_currencies" ADD CONSTRAINT "branch_currencies_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "partner_payment_currencies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "partner_id" UUID NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "settlement_mode" TEXT NOT NULL DEFAULT 'SAME_AS_INVOICE',
  "rate_basis" TEXT NOT NULL DEFAULT 'INVOICE_RATE',
  "is_enabled" BOOLEAN NOT NULL DEFAULT true,
  "applies_igtf" BOOLEAN NOT NULL DEFAULT false,
  "requires_rate_reason" BOOLEAN NOT NULL DEFAULT false,
  "valid_from" TIMESTAMP(3),
  "valid_to" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "partner_payment_currencies_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "partner_payment_currencies_partner_id_currency_key"
  ON "partner_payment_currencies" ("partner_id", "currency");
CREATE INDEX IF NOT EXISTS "partner_payment_currencies_tenant_partner_enabled_idx"
  ON "partner_payment_currencies" ("tenant_id", "partner_id", "is_enabled");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'partner_payment_currencies_tenant_id_fkey') THEN
    ALTER TABLE "partner_payment_currencies" ADD CONSTRAINT "partner_payment_currencies_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'partner_payment_currencies_partner_id_fkey') THEN
    ALTER TABLE "partner_payment_currencies" ADD CONSTRAINT "partner_payment_currencies_partner_id_fkey"
      FOREIGN KEY ("partner_id") REFERENCES "partners" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

INSERT INTO "tenant_currencies" ("id", "tenant_id", "currency", "is_base", "is_enabled", "display_order", "created_at", "updated_at")
SELECT gen_random_uuid(), t.id, CASE WHEN t.base_currency = 'VED' THEN 'VES' ELSE t.base_currency END, true, true, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "tenants" t
WHERE t.base_currency IS NOT NULL
ON CONFLICT ("tenant_id", "currency") DO UPDATE SET "is_base" = true, "is_enabled" = true;

INSERT INTO "tenant_currencies" ("id", "tenant_id", "currency", "is_base", "is_enabled", "display_order", "created_at", "updated_at")
SELECT DISTINCT ON (tenant_id, currency)
  gen_random_uuid(), tenant_id,
  CASE WHEN currency = 'VED' THEN 'VES' ELSE currency END,
  false, true, 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (
  SELECT tenant_id, from_currency AS currency FROM "currency_rates"
  UNION SELECT tenant_id, to_currency AS currency FROM "currency_rates"
  UNION SELECT tenant_id, currency FROM "cash_registers"
  UNION SELECT tenant_id, currency FROM "cash_register_balances"
  UNION SELECT tenant_id, currency FROM "cash_denominations"
  UNION SELECT tenant_id, currency FROM "payment_methods"
  UNION SELECT cr.tenant_id, cm.currency FROM "cash_movements" cm JOIN "cash_registers" cr ON cr.id = cm.register_id
  UNION SELECT tenant_id, default_currency AS currency FROM "partners" WHERE default_currency IS NOT NULL
) observed
WHERE currency IS NOT NULL AND LENGTH(TRIM(currency)) = 3
ON CONFLICT ("tenant_id", "currency") DO NOTHING;

INSERT INTO "partner_payment_currencies" (
  "id", "tenant_id", "partner_id", "currency", "settlement_mode", "rate_basis",
  "is_enabled", "applies_igtf", "requires_rate_reason", "created_at", "updated_at"
)
SELECT gen_random_uuid(), p.tenant_id, p.id,
  CASE WHEN p.default_currency = 'VED' THEN 'VES' ELSE p.default_currency END,
  'SAME_AS_INVOICE', 'INVOICE_RATE', true,
  CASE WHEN CASE WHEN p.default_currency = 'VED' THEN 'VES' ELSE p.default_currency END <> t.base_currency THEN true ELSE false END,
  false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "partners" p
JOIN "tenants" t ON t.id = p.tenant_id
WHERE p.default_currency IS NOT NULL AND LENGTH(TRIM(p.default_currency)) = 3
ON CONFLICT ("partner_id", "currency") DO NOTHING;
