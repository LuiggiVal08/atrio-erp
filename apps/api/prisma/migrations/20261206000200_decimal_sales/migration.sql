-- T1c-1: sales monetary fields Float -> Decimal
ALTER TABLE "sales_orders"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18, 2) USING "subtotal"::numeric(18, 2),
  ALTER COLUMN "subtotal" SET DEFAULT 0,
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18, 2) USING "tax_amount"::numeric(18, 2),
  ALTER COLUMN "tax_amount" SET DEFAULT 0,
  ALTER COLUMN "total" TYPE DECIMAL(18, 2) USING "total"::numeric(18, 2),
  ALTER COLUMN "total" SET DEFAULT 0,
  ALTER COLUMN "advance_applied_total" TYPE DECIMAL(18, 2) USING "advance_applied_total"::numeric(18, 2),
  ALTER COLUMN "advance_applied_total" SET DEFAULT 0,
  ALTER COLUMN "receivable_total" TYPE DECIMAL(18, 2) USING "receivable_total"::numeric(18, 2),
  ALTER COLUMN "receivable_total" SET DEFAULT 0;

ALTER TABLE "sales_order_lines"
  ALTER COLUMN "unit_price" TYPE DECIMAL(18, 6) USING "unit_price"::numeric(18, 6),
  ALTER COLUMN "unit_price_snapshot" TYPE DECIMAL(18, 6) USING "unit_price_snapshot"::numeric(18, 6),
  ALTER COLUMN "cost_snapshot" TYPE DECIMAL(18, 6) USING "cost_snapshot"::numeric(18, 6),
  ALTER COLUMN "line_total" TYPE DECIMAL(18, 2) USING "line_total"::numeric(18, 2);

ALTER TABLE "sales_invoices"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18, 2) USING "subtotal"::numeric(18, 2),
  ALTER COLUMN "subtotal" SET DEFAULT 0,
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18, 2) USING "tax_amount"::numeric(18, 2),
  ALTER COLUMN "tax_amount" SET DEFAULT 0,
  ALTER COLUMN "total" TYPE DECIMAL(18, 2) USING "total"::numeric(18, 2),
  ALTER COLUMN "total" SET DEFAULT 0,
  ALTER COLUMN "advance_applied_total" TYPE DECIMAL(18, 2) USING "advance_applied_total"::numeric(18, 2),
  ALTER COLUMN "advance_applied_total" SET DEFAULT 0,
  ALTER COLUMN "receivable_total" TYPE DECIMAL(18, 2) USING "receivable_total"::numeric(18, 2),
  ALTER COLUMN "receivable_total" SET DEFAULT 0;

ALTER TABLE "sales_returns"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18, 2) USING "subtotal"::numeric(18, 2),
  ALTER COLUMN "subtotal" SET DEFAULT 0,
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18, 2) USING "tax_amount"::numeric(18, 2),
  ALTER COLUMN "tax_amount" SET DEFAULT 0,
  ALTER COLUMN "total" TYPE DECIMAL(18, 2) USING "total"::numeric(18, 2),
  ALTER COLUMN "total" SET DEFAULT 0;
