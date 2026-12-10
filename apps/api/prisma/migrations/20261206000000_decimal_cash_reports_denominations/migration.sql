-- T1a: cash/report monetary fields Float -> Decimal
ALTER TABLE "cash_denominations"
  ALTER COLUMN "denomination" TYPE DECIMAL(18, 6) USING "denomination"::numeric(18, 6);

ALTER TABLE "cash_denomination_counts"
  ALTER COLUMN "denomination" TYPE DECIMAL(18, 6) USING "denomination"::numeric(18, 6),
  ALTER COLUMN "subtotal" TYPE DECIMAL(18, 2) USING "subtotal"::numeric(18, 2),
  ALTER COLUMN "subtotal" SET DEFAULT 0;

ALTER TABLE "cash_session_reports"
  ALTER COLUMN "expected_base" TYPE DECIMAL(18, 2) USING "expected_base"::numeric(18, 2),
  ALTER COLUMN "expected_base" SET DEFAULT 0,
  ALTER COLUMN "counted_base" TYPE DECIMAL(18, 2) USING "counted_base"::numeric(18, 2),
  ALTER COLUMN "counted_base" SET DEFAULT 0,
  ALTER COLUMN "difference_base" TYPE DECIMAL(18, 2) USING "difference_base"::numeric(18, 2),
  ALTER COLUMN "difference_base" SET DEFAULT 0;
