ALTER TABLE "payment_lines"
  ADD COLUMN IF NOT EXISTS "surcharge_amount" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "surcharge_base_amount" DOUBLE PRECISION;

ALTER TABLE "cash_movements"
  ADD COLUMN IF NOT EXISTS "surcharge_amount" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "surcharge_base_amount" DOUBLE PRECISION;
