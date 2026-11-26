-- CreateEnum
DO $$
BEGIN
  CREATE TYPE "PartnerTaxRegime" AS ENUM ('FORMAL', 'ORDINARY', 'SPECIAL', 'PUBLIC');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- AlterTable
ALTER TABLE "partners" ADD COLUMN IF NOT EXISTS "tax_regime" "PartnerTaxRegime";

-- Backfill
UPDATE "partners"
SET "tax_regime" = CASE
  WHEN lower("fiscal_condition") IN ('special', 'especial') THEN 'SPECIAL'::"PartnerTaxRegime"
  WHEN lower("fiscal_condition") IN ('public', 'publico', 'público') THEN 'PUBLIC'::"PartnerTaxRegime"
  WHEN lower("fiscal_condition") IN ('formal', 'responsable') THEN 'FORMAL'::"PartnerTaxRegime"
  ELSE 'ORDINARY'::"PartnerTaxRegime"
END
WHERE "tax_regime" IS NULL;
