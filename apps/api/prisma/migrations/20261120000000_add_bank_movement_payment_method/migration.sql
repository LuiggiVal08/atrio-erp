ALTER TABLE "bank_movements"
  ADD COLUMN IF NOT EXISTS "payment_method" TEXT;
