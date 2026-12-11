-- T1e: services, receivables, advances, banking and wallet money fields Float -> Decimal
ALTER TABLE "services"
  ALTER COLUMN "default_amount" TYPE DECIMAL(18, 2) USING "default_amount"::numeric(18, 2),
  ALTER COLUMN "default_amount" SET DEFAULT 0;

ALTER TABLE "service_bills"
  ALTER COLUMN "amount" TYPE DECIMAL(18, 2) USING "amount"::numeric(18, 2),
  ALTER COLUMN "amount" SET DEFAULT 0,
  ALTER COLUMN "paid_amount" TYPE DECIMAL(18, 2) USING "paid_amount"::numeric(18, 2),
  ALTER COLUMN "paid_amount" SET DEFAULT 0,
  ALTER COLUMN "igtf_amount" TYPE DECIMAL(18, 2) USING "igtf_amount"::numeric(18, 2),
  ALTER COLUMN "igtf_amount" SET DEFAULT 0;

ALTER TABLE "advance_payments"
  ALTER COLUMN "amount" TYPE DECIMAL(18, 2) USING "amount"::numeric(18, 2);

ALTER TABLE "receivables"
  ALTER COLUMN "original_amount" TYPE DECIMAL(18, 2) USING "original_amount"::numeric(18, 2),
  ALTER COLUMN "balance" TYPE DECIMAL(18, 2) USING "balance"::numeric(18, 2);

ALTER TABLE "bank_accounts"
  ALTER COLUMN "balance" TYPE DECIMAL(18, 2) USING "balance"::numeric(18, 2),
  ALTER COLUMN "balance" SET DEFAULT 0;

ALTER TABLE "wallets"
  ALTER COLUMN "balance" TYPE DECIMAL(18, 2) USING "balance"::numeric(18, 2),
  ALTER COLUMN "balance" SET DEFAULT 0;

ALTER TABLE "notifications"
  ALTER COLUMN "amount" TYPE DECIMAL(18, 2) USING "amount"::numeric(18, 2);
