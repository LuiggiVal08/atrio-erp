ALTER TABLE "tenants"
  ADD COLUMN IF NOT EXISTS "reference_currency" CHAR(3);

ALTER TABLE "branches"
  ADD COLUMN IF NOT EXISTS "reference_currency" CHAR(3);
