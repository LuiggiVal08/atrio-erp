-- T1d: catalog/product/price/cost monetary fields Float -> Decimal
ALTER TABLE "purchase_invoice_line_taxes"
  ALTER COLUMN "base_imponible" TYPE DECIMAL(18, 2) USING "base_imponible"::numeric(18, 2),
  ALTER COLUMN "amount" TYPE DECIMAL(18, 2) USING "amount"::numeric(18, 2);

ALTER TABLE "products"
  ALTER COLUMN "unit_price" TYPE DECIMAL(18, 6) USING "unit_price"::numeric(18, 6),
  ALTER COLUMN "unit_price" SET DEFAULT 0,
  ALTER COLUMN "cost_price" TYPE DECIMAL(18, 6) USING "cost_price"::numeric(18, 6),
  ALTER COLUMN "cost_price" SET DEFAULT 0;

ALTER TABLE "product_cost_history"
  ALTER COLUMN "unit_cost" TYPE DECIMAL(18, 6) USING "unit_cost"::numeric(18, 6),
  ALTER COLUMN "average_cost" TYPE DECIMAL(18, 6) USING "average_cost"::numeric(18, 6),
  ALTER COLUMN "average_cost" SET DEFAULT 0,
  ALTER COLUMN "last_cost" TYPE DECIMAL(18, 6) USING "last_cost"::numeric(18, 6),
  ALTER COLUMN "last_cost" SET DEFAULT 0;

ALTER TABLE "stock_lots"
  ALTER COLUMN "unit_cost" TYPE DECIMAL(18, 6) USING "unit_cost"::numeric(18, 6);

ALTER TABLE "sales_price_list_items"
  ALTER COLUMN "price" TYPE DECIMAL(18, 6) USING "price"::numeric(18, 6);

ALTER TABLE "price_list_items"
  ALTER COLUMN "unit_price" TYPE DECIMAL(18, 6) USING "unit_price"::numeric(18, 6);

ALTER TABLE "price_revision_items"
  ALTER COLUMN "unit_price" TYPE DECIMAL(18, 6) USING "unit_price"::numeric(18, 6),
  ALTER COLUMN "base_unit_cost" TYPE DECIMAL(18, 6) USING "base_unit_cost"::numeric(18, 6);

ALTER TABLE "production_entry_lines"
  ALTER COLUMN "unit_cost" TYPE DECIMAL(18, 6) USING "unit_cost"::numeric(18, 6),
  ALTER COLUMN "unit_cost" SET DEFAULT 0;
