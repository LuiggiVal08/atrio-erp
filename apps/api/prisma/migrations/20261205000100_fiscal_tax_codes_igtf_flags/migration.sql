ALTER TABLE "tenants"
  ADD COLUMN IF NOT EXISTS "is_special_taxpayer" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "localization_taxes"
  ADD COLUMN IF NOT EXISTS "local_code" TEXT;

ALTER TABLE "localization_taxes"
  ALTER COLUMN "rate" TYPE DECIMAL(5,2) USING ROUND("rate"::numeric, 2);

ALTER TABLE "payment_methods"
  ADD COLUMN IF NOT EXISTS "apply_transaction_tax" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "transaction_tax_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payment_methods_transaction_tax_id_fkey'
  ) THEN
    ALTER TABLE "payment_methods"
      ADD CONSTRAINT "payment_methods_transaction_tax_id_fkey"
      FOREIGN KEY ("transaction_tax_id") REFERENCES "localization_taxes"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "document_lines"
  ADD COLUMN IF NOT EXISTS "tax_code" TEXT,
  ADD COLUMN IF NOT EXISTS "tax_local_code" TEXT;

CREATE INDEX IF NOT EXISTS "localization_taxes_tenant_id_local_code_valid_from_idx"
  ON "localization_taxes"("tenant_id", "local_code", "valid_from");

-- Normalize rates that were stored as decimal factors by the fiscal UI bug (0.16 => 16).
UPDATE "localization_taxes"
SET "rate" = ROUND(("rate" * 100)::numeric, 2)
WHERE "rate" > 0 AND "rate" <= 1;

-- Canonicalize existing VE VAT/IGTF rows.
UPDATE "localization_taxes"
SET
  "code" = COALESCE(NULLIF("code", ''), CASE
    WHEN UPPER(COALESCE("type", '')) LIKE '%IGTF%' OR UPPER("name") LIKE '%IGTF%' THEN 'VE_IGTF_3'
    WHEN "liability" = 'EXENTO' OR UPPER(COALESCE("type", '')) = 'EXENTO' OR UPPER("name") LIKE '%EXENT%' THEN 'VE_IVA_0'
    WHEN ROUND("rate"::numeric, 2) = 8.00 THEN 'VE_IVA_8'
    WHEN ROUND("rate"::numeric, 2) = 31.00 THEN 'VE_IVA_31'
    WHEN ROUND("rate"::numeric, 2) = 16.00 THEN 'VE_IVA_16'
    ELSE "code"
  END),
  "local_code" = COALESCE(NULLIF("local_code", ''), CASE
    WHEN UPPER(COALESCE("type", '')) LIKE '%IGTF%' OR UPPER("name") LIKE '%IGTF%' THEN 'IGTF'
    WHEN "liability" = 'EXENTO' OR UPPER(COALESCE("type", '')) = 'EXENTO' OR UPPER("name") LIKE '%EXENT%' THEN 'E'
    WHEN ROUND("rate"::numeric, 2) = 8.00 THEN 'R'
    WHEN ROUND("rate"::numeric, 2) = 31.00 THEN 'A'
    WHEN ROUND("rate"::numeric, 2) = 16.00 THEN 'G'
    ELSE NULL
  END),
  "type" = CASE
    WHEN UPPER(COALESCE("type", '')) LIKE '%IGTF%' OR UPPER("name") LIKE '%IGTF%' THEN 'TRANSACTION_TAX'
    WHEN UPPER(COALESCE("type", '')) IN ('PERCENTAGE', 'FIXED', 'VAT', 'EXENTO') THEN 'VAT'
    ELSE COALESCE(NULLIF("type", ''), 'VAT')
  END,
  "liability" = CASE
    WHEN UPPER(COALESCE("type", '')) LIKE '%IGTF%' OR UPPER("name") LIKE '%IGTF%' THEN 'GRAVADO'::"TaxLiability"
    WHEN "liability" = 'EXENTO' OR UPPER(COALESCE("type", '')) = 'EXENTO' OR UPPER("name") LIKE '%EXENT%' OR ROUND("rate"::numeric, 2) = 0 THEN 'EXENTO'::"TaxLiability"
    ELSE 'GRAVADO'::"TaxLiability"
  END,
  "calculation_base" = CASE
    WHEN UPPER(COALESCE("type", '')) LIKE '%IGTF%' OR UPPER("name") LIKE '%IGTF%' THEN 'CURRENCY_PAYMENT'::"TaxCalculationBase"
    ELSE 'LINE_NET'::"TaxCalculationBase"
  END
WHERE "country" = 'VE';

-- Ensure Suntuario 31% exists for VE tenants.
INSERT INTO "localization_taxes" (
  "id", "tenant_id", "code", "local_code", "name", "rate", "type", "country",
  "liability", "calculation_base", "valid_from", "is_active", "created_at", "updated_at"
)
SELECT
  gen_random_uuid(), t.id, 'VE_IVA_31', 'A', 'IVA Suntuario 31%', 31.00, 'VAT', 'VE',
  'GRAVADO'::"TaxLiability", 'LINE_NET'::"TaxCalculationBase", now(), true, now(), now()
FROM "tenants" t
WHERE t.country = 'VE'
  AND NOT EXISTS (
    SELECT 1 FROM "localization_taxes" lt
    WHERE lt."tenant_id" = t.id
      AND lt."country" = 'VE'
      AND (lt."local_code" = 'A' OR lt."code" = 'VE_IVA_31' OR ROUND(lt."rate"::numeric, 2) = 31.00)
  );

-- Ensure IGTF 3% exists for VE tenants.
INSERT INTO "localization_taxes" (
  "id", "tenant_id", "code", "local_code", "name", "rate", "type", "country",
  "liability", "calculation_base", "valid_from", "is_active", "created_at", "updated_at"
)
SELECT
  gen_random_uuid(), t.id, 'VE_IGTF_3', 'IGTF', 'IGTF 3%', 3.00, 'TRANSACTION_TAX', 'VE',
  'GRAVADO'::"TaxLiability", 'CURRENCY_PAYMENT'::"TaxCalculationBase", now(), true, now(), now()
FROM "tenants" t
WHERE t.country = 'VE'
  AND NOT EXISTS (
    SELECT 1 FROM "localization_taxes" lt
    WHERE lt."tenant_id" = t.id
      AND lt."country" = 'VE'
      AND (lt."local_code" = 'IGTF' OR lt."code" = 'VE_IGTF_3' OR UPPER(COALESCE(lt."type", '')) = 'TRANSACTION_TAX')
  );

-- Backfill product tax from category default when missing.
UPDATE "products" p
SET "tax_id" = c."default_tax_id"
FROM "product_categories" c
WHERE p."category_id" = c."id"
  AND p."tax_id" IS NULL
  AND c."default_tax_id" IS NOT NULL;

-- Backfill historical document line tax codes.
UPDATE "document_lines" dl
SET
  "tax_code" = CASE
    WHEN dl."tax_liability" = 'EXENTO' OR ROUND(dl."tax_rate"::numeric, 2) = 0 THEN 'VE_IVA_0'
    WHEN ROUND(dl."tax_rate"::numeric, 2) = 8.00 THEN 'VE_IVA_8'
    WHEN ROUND(dl."tax_rate"::numeric, 2) = 31.00 THEN 'VE_IVA_31'
    WHEN ROUND(dl."tax_rate"::numeric, 2) = 16.00 THEN 'VE_IVA_16'
    ELSE dl."tax_code"
  END,
  "tax_local_code" = CASE
    WHEN dl."tax_liability" = 'EXENTO' OR ROUND(dl."tax_rate"::numeric, 2) = 0 THEN 'E'
    WHEN ROUND(dl."tax_rate"::numeric, 2) = 8.00 THEN 'R'
    WHEN ROUND(dl."tax_rate"::numeric, 2) = 31.00 THEN 'A'
    WHEN ROUND(dl."tax_rate"::numeric, 2) = 16.00 THEN 'G'
    ELSE dl."tax_local_code"
  END
WHERE dl."tax_code" IS NULL OR dl."tax_local_code" IS NULL;
