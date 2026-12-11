-- T1f: stock quantity fields Float -> Decimal
ALTER TABLE "stock"
  ALTER COLUMN "quantity" TYPE DECIMAL(18, 6) USING "quantity"::numeric(18, 6),
  ALTER COLUMN "quantity" SET DEFAULT 0,
  ALTER COLUMN "committed_quantity" TYPE DECIMAL(18, 6) USING "committed_quantity"::numeric(18, 6),
  ALTER COLUMN "committed_quantity" SET DEFAULT 0;

ALTER TABLE "stock_movements"
  ALTER COLUMN "quantity" TYPE DECIMAL(18, 6) USING "quantity"::numeric(18, 6),
  ALTER COLUMN "quantity" SET DEFAULT 0,
  ALTER COLUMN "balance_before" TYPE DECIMAL(18, 6) USING "balance_before"::numeric(18, 6),
  ALTER COLUMN "balance_after" TYPE DECIMAL(18, 6) USING "balance_after"::numeric(18, 6);

ALTER TABLE "stock_lots"
  ALTER COLUMN "quantity" TYPE DECIMAL(18, 6) USING "quantity"::numeric(18, 6),
  ALTER COLUMN "quantity" SET DEFAULT 0,
  ALTER COLUMN "received_quantity" TYPE DECIMAL(18, 6) USING "received_quantity"::numeric(18, 6);

ALTER TABLE "stock_transfers"
  ALTER COLUMN "quantity" TYPE DECIMAL(18, 6) USING "quantity"::numeric(18, 6),
  ALTER COLUMN "quantity" SET DEFAULT 0,
  ALTER COLUMN "received_quantity" TYPE DECIMAL(18, 6) USING "received_quantity"::numeric(18, 6),
  ALTER COLUMN "received_quantity" SET DEFAULT 0,
  ALTER COLUMN "shortage_quantity" TYPE DECIMAL(18, 6) USING "shortage_quantity"::numeric(18, 6),
  ALTER COLUMN "shortage_quantity" SET DEFAULT 0;
