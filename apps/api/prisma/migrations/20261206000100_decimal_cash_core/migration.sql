-- T1b: cash core monetary fields Float -> Decimal
ALTER TABLE "pos_sessions"
  ALTER COLUMN "opening_balance" TYPE DECIMAL(18, 2) USING "opening_balance"::numeric(18, 2),
  ALTER COLUMN "opening_balance" SET DEFAULT 0,
  ALTER COLUMN "closing_balance" TYPE DECIMAL(18, 2) USING "closing_balance"::numeric(18, 2),
  ALTER COLUMN "closing_difference" TYPE DECIMAL(18, 2) USING "closing_difference"::numeric(18, 2),
  ALTER COLUMN "close_tolerance" TYPE DECIMAL(18, 4) USING "close_tolerance"::numeric(18, 4),
  ALTER COLUMN "close_tolerance" SET DEFAULT 0.01;

ALTER TABLE "cash_registers"
  ALTER COLUMN "balance" TYPE DECIMAL(18, 2) USING "balance"::numeric(18, 2),
  ALTER COLUMN "balance" SET DEFAULT 0;

ALTER TABLE "cash_movements"
  ALTER COLUMN "amount" TYPE DECIMAL(18, 2) USING "amount"::numeric(18, 2),
  ALTER COLUMN "amount" SET DEFAULT 0,
  ALTER COLUMN "base_amount" TYPE DECIMAL(18, 2) USING "base_amount"::numeric(18, 2),
  ALTER COLUMN "base_amount" SET DEFAULT 0,
  ALTER COLUMN "applied_document_amount" TYPE DECIMAL(18, 2) USING "applied_document_amount"::numeric(18, 2),
  ALTER COLUMN "igtf_amount" TYPE DECIMAL(18, 2) USING "igtf_amount"::numeric(18, 2),
  ALTER COLUMN "igtf_base_amount" TYPE DECIMAL(18, 2) USING "igtf_base_amount"::numeric(18, 2),
  ALTER COLUMN "surcharge_amount" TYPE DECIMAL(18, 2) USING "surcharge_amount"::numeric(18, 2),
  ALTER COLUMN "surcharge_base_amount" TYPE DECIMAL(18, 2) USING "surcharge_base_amount"::numeric(18, 2);

ALTER TABLE "cash_register_balances"
  ALTER COLUMN "balance" TYPE DECIMAL(18, 2) USING "balance"::numeric(18, 2),
  ALTER COLUMN "balance" SET DEFAULT 0;

ALTER TABLE "payment_lines"
  ALTER COLUMN "amount" TYPE DECIMAL(18, 2) USING "amount"::numeric(18, 2),
  ALTER COLUMN "amount" SET DEFAULT 0,
  ALTER COLUMN "base_amount" TYPE DECIMAL(18, 2) USING "base_amount"::numeric(18, 2),
  ALTER COLUMN "base_amount" SET DEFAULT 0,
  ALTER COLUMN "applied_document_amount" TYPE DECIMAL(18, 2) USING "applied_document_amount"::numeric(18, 2),
  ALTER COLUMN "igtf_amount" TYPE DECIMAL(18, 2) USING "igtf_amount"::numeric(18, 2),
  ALTER COLUMN "igtf_base_amount" TYPE DECIMAL(18, 2) USING "igtf_base_amount"::numeric(18, 2),
  ALTER COLUMN "surcharge_amount" TYPE DECIMAL(18, 2) USING "surcharge_amount"::numeric(18, 2),
  ALTER COLUMN "surcharge_base_amount" TYPE DECIMAL(18, 2) USING "surcharge_base_amount"::numeric(18, 2),
  ALTER COLUMN "withholding_amount" TYPE DECIMAL(18, 2) USING "withholding_amount"::numeric(18, 2),
  ALTER COLUMN "withholding_base_amount" TYPE DECIMAL(18, 2) USING "withholding_base_amount"::numeric(18, 2);
