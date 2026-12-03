ALTER TABLE "purchase_orders"
  ADD COLUMN IF NOT EXISTS "supplier_tax_id_value" TEXT,
  ADD COLUMN IF NOT EXISTS "supplier_tax_id_country" CHAR(2),
  ADD COLUMN IF NOT EXISTS "supplier_tax_id_type" TEXT,
  ADD COLUMN IF NOT EXISTS "supplier_fiscal_condition" TEXT,
  ADD COLUMN IF NOT EXISTS "payment_terms" TEXT,
  ADD COLUMN IF NOT EXISTS "issue_date" DATE,
  ADD COLUMN IF NOT EXISTS "supplier_quote_reference" TEXT,
  ADD COLUMN IF NOT EXISTS "base_currency" CHAR(3) NOT NULL DEFAULT 'VES',
  ADD COLUMN IF NOT EXISTS "base_total" DECIMAL(15, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "global_discount_rate" DECIMAL(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "global_discount_amount" DECIMAL(15, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "withholding_amount" DECIMAL(15, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "supplier_notes" TEXT,
  ADD COLUMN IF NOT EXISTS "internal_notes" TEXT;

ALTER TABLE "partners"
  ADD COLUMN IF NOT EXISTS "fiscal_condition" TEXT;

UPDATE "purchase_orders" AS po
SET
  "supplier_tax_id_value" = p."tax_id_value",
  "supplier_tax_id_country" = p."tax_id_country",
  "supplier_tax_id_type" = p."tax_id_type",
  "supplier_fiscal_condition" = p."fiscal_condition",
  "payment_terms" = p."payment_terms"
FROM "partners" AS p
WHERE p."id" = po."vendor_id"
  AND po."supplier_tax_id_value" IS NULL;
