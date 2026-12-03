-- Cash registers: mandatory branch and per-branch code
ALTER TABLE "cash_registers"
  ADD COLUMN IF NOT EXISTS "branch_id" UUID,
  ADD COLUMN IF NOT EXISTS "code" TEXT NOT NULL DEFAULT '';

DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN SELECT id FROM "tenants" LOOP
    IF NOT EXISTS (SELECT 1 FROM "branches" WHERE "tenant_id" = t.id) THEN
      INSERT INTO "branches" ("id", "tenant_id", "name", "code", "is_active", "created_at")
      VALUES (gen_random_uuid(), t.id, 'Sucursal principal', 'MAIN', true, CURRENT_TIMESTAMP);
    END IF;
  END LOOP;
END $$;

UPDATE "cash_registers" cr
SET "branch_id" = (
  SELECT b."id" FROM "branches" b
  WHERE b."tenant_id" = cr."tenant_id"
  ORDER BY b."created_at" ASC
  LIMIT 1
)
WHERE cr."branch_id" IS NULL;

UPDATE "cash_registers"
SET "code" = 'CJA-' || substr("id"::text, 1, 8)
WHERE "code" = '';

ALTER TABLE "cash_registers" ALTER COLUMN "branch_id" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "cash_registers_tenant_id_branch_id_idx" ON "cash_registers" ("tenant_id", "branch_id");
CREATE UNIQUE INDEX IF NOT EXISTS "cash_registers_tenant_id_branch_id_code_key" ON "cash_registers" ("tenant_id", "branch_id", "code");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_registers_branch_id_fkey') THEN
    ALTER TABLE "cash_registers"
      ADD CONSTRAINT "cash_registers_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- Session close metadata: server-computed totals, blind close and review flag
ALTER TABLE "pos_sessions"
  ADD COLUMN IF NOT EXISTS "justification_note" TEXT,
  ADD COLUMN IF NOT EXISTS "opening_by_currency" JSONB,
  ADD COLUMN IF NOT EXISTS "counted_by_currency" JSONB,
  ADD COLUMN IF NOT EXISTS "difference_by_currency" JSONB,
  ADD COLUMN IF NOT EXISTS "expected_by_currency" JSONB,
  ADD COLUMN IF NOT EXISTS "close_tolerance" DOUBLE PRECISION NOT NULL DEFAULT 0.01,
  ADD COLUMN IF NOT EXISTS "requires_approval" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "has_discrepancy" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "blind_close" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "counts_submitted_at" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "pos_sessions_tenant_id_cash_register_id_opened_at_idx"
  ON "pos_sessions" ("tenant_id", "cash_register_id", "opened_at" DESC);
CREATE INDEX IF NOT EXISTS "pos_sessions_tenant_id_user_id_opened_at_idx"
  ON "pos_sessions" ("tenant_id", "user_id", "opened_at" DESC);

-- Strict rules: at most one OPEN session per register and per user.
-- Legacy duplicate OPEN sessions are closed (never deleted) keeping the newest one.
WITH ranked AS (
  SELECT "id", row_number() OVER (
    PARTITION BY "tenant_id", "cash_register_id" ORDER BY "opened_at" DESC, "created_at" DESC
  ) AS rn
  FROM "pos_sessions" WHERE "status" = 'open'
)
UPDATE "pos_sessions" s
SET "status" = 'closed',
    "closed_at" = COALESCE(s."closed_at", s."opened_at"),
    "closing_note" = COALESCE(s."closing_note", 'Cerrada automáticamente por la migración de integridad de sesiones')
FROM ranked r
WHERE s."id" = r."id" AND r."rn" > 1;

WITH ranked AS (
  SELECT "id", row_number() OVER (
    PARTITION BY "tenant_id", "user_id" ORDER BY "opened_at" DESC, "created_at" DESC
  ) AS rn
  FROM "pos_sessions" WHERE "status" = 'open' AND "user_id" IS NOT NULL
)
UPDATE "pos_sessions" s
SET "status" = 'closed',
    "closed_at" = COALESCE(s."closed_at", s."opened_at"),
    "closing_note" = COALESCE(s."closing_note", 'Cerrada automáticamente por la migración de integridad de sesiones')
FROM ranked r
WHERE s."id" = r."id" AND r."rn" > 1;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "pos_sessions" WHERE "status" = 'open'
    GROUP BY "tenant_id", "cash_register_id" HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Multiple OPEN cash sessions per register exist; resolve them before applying this migration';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "pos_sessions" WHERE "status" = 'open' AND "user_id" IS NOT NULL
    GROUP BY "tenant_id", "user_id" HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Multiple OPEN cash sessions per user exist; resolve them before applying this migration';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "cash_sessions_one_open_per_register"
  ON "pos_sessions" ("tenant_id", "cash_register_id") WHERE "status" = 'open';
CREATE UNIQUE INDEX IF NOT EXISTS "cash_sessions_one_open_per_user"
  ON "pos_sessions" ("tenant_id", "user_id") WHERE "status" = 'open';

-- Movement subtypes and manual-movement reason/reference
ALTER TABLE "cash_movements"
  ADD COLUMN IF NOT EXISTS "movement_type" TEXT,
  ADD COLUMN IF NOT EXISTS "reason" TEXT,
  ADD COLUMN IF NOT EXISTS "reference" TEXT;

UPDATE "cash_movements"
SET "session_id" = NULL
WHERE "session_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "pos_sessions" p WHERE p."id" = "cash_movements"."session_id");

CREATE INDEX IF NOT EXISTS "cash_movements_session_id_idx" ON "cash_movements" ("session_id");
CREATE INDEX IF NOT EXISTS "cash_movements_register_id_created_at_idx" ON "cash_movements" ("register_id", "created_at" DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_movements_session_id_fkey') THEN
    ALTER TABLE "cash_movements"
      ADD CONSTRAINT "cash_movements_session_id_fkey"
      FOREIGN KEY ("session_id") REFERENCES "pos_sessions" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Per-currency physical drawer balances
CREATE TABLE IF NOT EXISTS "cash_register_balances" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "register_id" UUID NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "balance" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cash_register_balances_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "cash_register_balances_register_id_currency_key"
  ON "cash_register_balances" ("register_id", "currency");
CREATE INDEX IF NOT EXISTS "cash_register_balances_tenant_id_register_id_idx"
  ON "cash_register_balances" ("tenant_id", "register_id");

INSERT INTO "cash_register_balances" ("id", "tenant_id", "register_id", "currency", "balance", "updated_at")
SELECT gen_random_uuid(), r."tenant_id", r."id", m."currency",
       SUM(CASE WHEN m."type" = 'in' THEN m."amount" ELSE -m."amount" END), CURRENT_TIMESTAMP
FROM "cash_registers" r
JOIN "cash_movements" m ON m."register_id" = r."id"
GROUP BY r."tenant_id", r."id", m."currency"
ON CONFLICT ("register_id", "currency") DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_register_balances_tenant_id_fkey') THEN
    ALTER TABLE "cash_register_balances" ADD CONSTRAINT "cash_register_balances_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_register_balances_register_id_fkey') THEN
    ALTER TABLE "cash_register_balances" ADD CONSTRAINT "cash_register_balances_register_id_fkey"
      FOREIGN KEY ("register_id") REFERENCES "cash_registers" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Configurable denomination catalog per tenant/currency
CREATE TABLE IF NOT EXISTS "cash_denominations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "denomination" DOUBLE PRECISION NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cash_denominations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "cash_denominations_tenant_id_currency_denomination_key"
  ON "cash_denominations" ("tenant_id", "currency", "denomination");
CREATE INDEX IF NOT EXISTS "cash_denominations_tenant_id_currency_idx"
  ON "cash_denominations" ("tenant_id", "currency");

DO $$
DECLARE t RECORD; v DOUBLE PRECISION;
BEGIN
  FOR t IN SELECT id FROM "tenants" LOOP
    FOREACH v IN ARRAY ARRAY[100, 50, 20, 10, 5, 2, 1]::DOUBLE PRECISION[] LOOP
      INSERT INTO "cash_denominations" ("id", "tenant_id", "currency", "denomination", "is_active", "created_at")
      VALUES (gen_random_uuid(), t.id, 'USD', v, true, CURRENT_TIMESTAMP)
      ON CONFLICT ("tenant_id", "currency", "denomination") DO NOTHING;
    END LOOP;
    FOREACH v IN ARRAY ARRAY[500, 200, 100, 50, 20, 10, 5, 1, 0.50]::DOUBLE PRECISION[] LOOP
      INSERT INTO "cash_denominations" ("id", "tenant_id", "currency", "denomination", "is_active", "created_at")
      VALUES (gen_random_uuid(), t.id, 'VES', v, true, CURRENT_TIMESTAMP)
      ON CONFLICT ("tenant_id", "currency", "denomination") DO NOTHING;
    END LOOP;
  END LOOP;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_denominations_tenant_id_fkey') THEN
    ALTER TABLE "cash_denominations" ADD CONSTRAINT "cash_denominations_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- Physical counts captured before the expected balance is revealed
CREATE TABLE IF NOT EXISTS "cash_denomination_counts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "denomination_id" UUID,
  "currency" CHAR(3) NOT NULL,
  "denomination" DOUBLE PRECISION NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 0,
  "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "count_type" TEXT NOT NULL,
  "counted_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cash_denomination_counts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "cash_denomination_counts_session_type_currency_denomination_key"
  ON "cash_denomination_counts" ("session_id", "count_type", "currency", "denomination");
CREATE INDEX IF NOT EXISTS "cash_denomination_counts_tenant_id_session_id_idx"
  ON "cash_denomination_counts" ("tenant_id", "session_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_denomination_counts_tenant_id_fkey') THEN
    ALTER TABLE "cash_denomination_counts" ADD CONSTRAINT "cash_denomination_counts_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_denomination_counts_session_id_fkey') THEN
    ALTER TABLE "cash_denomination_counts" ADD CONSTRAINT "cash_denomination_counts_session_id_fkey"
      FOREIGN KEY ("session_id") REFERENCES "pos_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cash_denomination_counts_denomination_id_fkey') THEN
    ALTER TABLE "cash_denomination_counts" ADD CONSTRAINT "cash_denomination_counts_denomination_id_fkey"
      FOREIGN KEY ("denomination_id") REFERENCES "cash_denominations" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Canonical 1:N payment lines for sales, advances and purchase invoices
CREATE TABLE IF NOT EXISTS "payment_lines" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "document_type" TEXT NOT NULL,
  "document_id" UUID NOT NULL,
  "cash_session_id" UUID,
  "cash_register_id" UUID,
  "payment_method_id" UUID,
  "method" TEXT NOT NULL,
  "destination_type" TEXT NOT NULL,
  "destination_id" UUID,
  "currency" CHAR(3) NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "exchange_rate" DOUBLE PRECISION NOT NULL DEFAULT 1,
  "base_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "applied_document_amount" DOUBLE PRECISION,
  "payment_reference" TEXT,
  "line_type" TEXT NOT NULL DEFAULT 'PAYMENT',
  "idempotency_key" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_lines_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "payment_lines_idempotency_key_key" ON "payment_lines" ("idempotency_key");
CREATE INDEX IF NOT EXISTS "payment_lines_document_idx" ON "payment_lines" ("tenant_id", "document_type", "document_id");
CREATE INDEX IF NOT EXISTS "payment_lines_cash_session_id_idx" ON "payment_lines" ("tenant_id", "cash_session_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_lines_tenant_id_fkey') THEN
    ALTER TABLE "payment_lines" ADD CONSTRAINT "payment_lines_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_lines_cash_session_id_fkey') THEN
    ALTER TABLE "payment_lines" ADD CONSTRAINT "payment_lines_cash_session_id_fkey"
      FOREIGN KEY ("cash_session_id") REFERENCES "pos_sessions" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
