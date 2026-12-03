ALTER TABLE "payment_methods"
  ADD COLUMN IF NOT EXISTS "destination_type" TEXT NOT NULL DEFAULT 'CASH_DRAWER';

UPDATE "payment_methods"
SET "destination_type" = CASE
  WHEN LOWER("type") IN ('digital', 'wallet') THEN 'WALLET'
  WHEN LOWER("type") IN ('card', 'transfer', 'mobile_payment', 'point', 'bank') THEN 'BANK_ACCOUNT'
  ELSE 'CASH_DRAWER'
END;

ALTER TABLE "cash_movements"
  ADD COLUMN IF NOT EXISTS "destination_type" TEXT,
  ADD COLUMN IF NOT EXISTS "destination_id" UUID,
  ADD COLUMN IF NOT EXISTS "currency_rate_id" UUID,
  ADD COLUMN IF NOT EXISTS "rate_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "applied_document_amount" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "payment_reference" TEXT;

ALTER TABLE "pos_sessions"
  ADD COLUMN IF NOT EXISTS "closing_by_currency" JSONB;

CREATE TABLE IF NOT EXISTS "wallets" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "provider" TEXT NOT NULL DEFAULT '',
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "balance" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "wallets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "wallets_tenant_id_name_key" ON "wallets"("tenant_id", "name");
CREATE INDEX IF NOT EXISTS "wallets_tenant_id_is_active_idx" ON "wallets"("tenant_id", "is_active");

CREATE TABLE IF NOT EXISTS "wallet_movements" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "wallet_id" UUID NOT NULL,
  "type" TEXT NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "currency" TEXT NOT NULL,
  "exchange_rate" DECIMAL(18,8) NOT NULL,
  "account_amount" DECIMAL(15,2) NOT NULL,
  "reference_type" TEXT,
  "reference_id" UUID,
  "payment_method" TEXT,
  "idempotency_key" TEXT,
  "description" TEXT,
  "user_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "wallet_movements_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "wallet_movements_idempotency_key_key" ON "wallet_movements"("idempotency_key");
CREATE INDEX IF NOT EXISTS "wallet_movements_tenant_id_wallet_id_created_at_idx" ON "wallet_movements"("tenant_id", "wallet_id", "created_at");

ALTER TABLE "wallets"
  ADD CONSTRAINT "wallets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "wallet_movements"
  ADD CONSTRAINT "wallet_movements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "wallet_movements_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
