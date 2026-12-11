-- T1c-2: purchase monetary fields Float -> Decimal
ALTER TABLE "purchase_orders"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18, 2) USING "subtotal"::numeric(18, 2),
  ALTER COLUMN "subtotal" SET DEFAULT 0,
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18, 2) USING "tax_amount"::numeric(18, 2),
  ALTER COLUMN "tax_amount" SET DEFAULT 0,
  ALTER COLUMN "total" TYPE DECIMAL(18, 2) USING "total"::numeric(18, 2),
  ALTER COLUMN "total" SET DEFAULT 0,
  ALTER COLUMN "base_total" TYPE DECIMAL(18, 2) USING "base_total"::numeric(18, 2),
  ALTER COLUMN "base_total" SET DEFAULT 0,
  ALTER COLUMN "global_discount_amount" TYPE DECIMAL(18, 2) USING "global_discount_amount"::numeric(18, 2),
  ALTER COLUMN "global_discount_amount" SET DEFAULT 0,
  ALTER COLUMN "withholding_amount" TYPE DECIMAL(18, 2) USING "withholding_amount"::numeric(18, 2),
  ALTER COLUMN "withholding_amount" SET DEFAULT 0;

ALTER TABLE "purchase_invoices"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18, 2) USING "subtotal"::numeric(18, 2),
  ALTER COLUMN "subtotal" SET DEFAULT 0,
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18, 2) USING "tax_amount"::numeric(18, 2),
  ALTER COLUMN "tax_amount" SET DEFAULT 0,
  ALTER COLUMN "discount_amount" TYPE DECIMAL(18, 2) USING "discount_amount"::numeric(18, 2),
  ALTER COLUMN "discount_amount" SET DEFAULT 0,
  ALTER COLUMN "withholding_amount" TYPE DECIMAL(18, 2) USING "withholding_amount"::numeric(18, 2),
  ALTER COLUMN "withholding_amount" SET DEFAULT 0,
  ALTER COLUMN "credit_fiscal_amount" TYPE DECIMAL(18, 2) USING "credit_fiscal_amount"::numeric(18, 2),
  ALTER COLUMN "credit_fiscal_amount" SET DEFAULT 0,
  ALTER COLUMN "total" TYPE DECIMAL(18, 2) USING "total"::numeric(18, 2),
  ALTER COLUMN "total" SET DEFAULT 0,
  ALTER COLUMN "paid_amount" TYPE DECIMAL(18, 2) USING "paid_amount"::numeric(18, 2),
  ALTER COLUMN "paid_amount" SET DEFAULT 0,
  ALTER COLUMN "credited_amount" TYPE DECIMAL(18, 2) USING "credited_amount"::numeric(18, 2),
  ALTER COLUMN "credited_amount" SET DEFAULT 0;

ALTER TABLE "purchase_invoice_lines"
  ALTER COLUMN "unit_price" TYPE DECIMAL(18, 6) USING "unit_price"::numeric(18, 6),
  ALTER COLUMN "discount_amount" TYPE DECIMAL(18, 2) USING "discount_amount"::numeric(18, 2),
  ALTER COLUMN "discount_amount" SET DEFAULT 0,
  ALTER COLUMN "line_total" TYPE DECIMAL(18, 2) USING "line_total"::numeric(18, 2);

ALTER TABLE "purchase_returns"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18, 2) USING "subtotal"::numeric(18, 2),
  ALTER COLUMN "subtotal" SET DEFAULT 0,
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18, 2) USING "tax_amount"::numeric(18, 2),
  ALTER COLUMN "tax_amount" SET DEFAULT 0,
  ALTER COLUMN "total" TYPE DECIMAL(18, 2) USING "total"::numeric(18, 2),
  ALTER COLUMN "total" SET DEFAULT 0;
