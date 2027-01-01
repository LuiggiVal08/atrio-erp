-- F4 Partner Credit Limit (ADR-0024 D5)
-- Add credit limit fields to partners table

ALTER TABLE "partners"
  ADD COLUMN IF NOT EXISTS "credit_limit" NUMERIC(18, 2),
  ADD COLUMN IF NOT EXISTS "credit_limit_currency" VARCHAR(8),
  ADD COLUMN IF NOT EXISTS "credit_blocked" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "credit_block_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "credit_blocked_at" TIMESTAMPTZ;

-- Comment for documentation
COMMENT ON COLUMN "partners"."credit_limit" IS 'Maximum credit amount allowed for this partner';
COMMENT ON COLUMN "partners"."credit_limit_currency" IS 'Currency code for credit limit (ISO 4217)';
COMMENT ON COLUMN "partners"."credit_blocked" IS 'Whether partner is blocked from further credit';
COMMENT ON COLUMN "partners"."credit_block_reason" IS 'Reason for credit block if applicable';
COMMENT ON COLUMN "partners"."credit_blocked_at" IS 'Timestamp when credit was blocked';