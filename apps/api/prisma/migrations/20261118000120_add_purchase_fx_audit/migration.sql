ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'RATE_EXCEPTION';

ALTER TABLE "purchase_orders"
  ADD COLUMN IF NOT EXISTS "exchange_rate" DECIMAL(15, 6) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "official_rate" DECIMAL(15, 6),
  ADD COLUMN IF NOT EXISTS "rate_variance_pct" DECIMAL(7, 4),
  ADD COLUMN IF NOT EXISTS "rate_source" TEXT NOT NULL DEFAULT 'BASE',
  ADD COLUMN IF NOT EXISTS "rate_frozen_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rate_reason" TEXT;

CREATE INDEX IF NOT EXISTS "purchase_orders_tenant_rate_frozen_idx" ON "purchase_orders"("tenant_id", "rate_frozen_at");
