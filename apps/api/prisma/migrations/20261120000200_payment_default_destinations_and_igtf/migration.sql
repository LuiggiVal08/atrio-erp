ALTER TABLE "payment_methods"
  ADD COLUMN IF NOT EXISTS "default_account_id" UUID,
  ADD COLUMN IF NOT EXISTS "default_wallet_id" UUID;

UPDATE "payment_methods"
SET "type" = CASE LOWER("type")
  WHEN 'card' THEN 'CARD_POS'
  WHEN 'card_pos' THEN 'CARD_POS'
  WHEN 'point' THEN 'CARD_POS'
  WHEN 'mobile_payment' THEN 'DIGITAL'
  WHEN 'wallet' THEN 'DIGITAL'
  WHEN 'cash' THEN 'CASH'
  WHEN 'transfer' THEN 'TRANSFER'
  WHEN 'bank_transfer' THEN 'TRANSFER'
  WHEN 'digital' THEN 'DIGITAL'
  ELSE 'OTHER'
END;

ALTER TABLE "wallets"
  ADD COLUMN IF NOT EXISTS "reference" TEXT;

UPDATE "wallets"
SET "provider" = 'OTHER'
WHERE "provider" IS NULL OR "provider" = '';

ALTER TABLE "cash_movements"
  ADD COLUMN IF NOT EXISTS "igtf_amount" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "igtf_base_amount" DOUBLE PRECISION;

CREATE INDEX IF NOT EXISTS "payment_methods_default_account_id_idx" ON "payment_methods"("default_account_id");
CREATE INDEX IF NOT EXISTS "payment_methods_default_wallet_id_idx" ON "payment_methods"("default_wallet_id");

ALTER TABLE "payment_methods"
  ADD CONSTRAINT "payment_methods_default_account_id_fkey" FOREIGN KEY ("default_account_id") REFERENCES "bank_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "payment_methods_default_wallet_id_fkey" FOREIGN KEY ("default_wallet_id") REFERENCES "wallets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
