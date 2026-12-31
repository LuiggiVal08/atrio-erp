-- T1f: accountancy rates/quantities Float -> Decimal
--
-- Group A: Porcentajes / tasas / comisiones / márgenes -> Decimal @db.Decimal(5, 2)
--

ALTER TABLE "purchase_invoice_lines"
  ALTER COLUMN "tax_rate" TYPE DECIMAL(5, 2) USING "tax_rate"::numeric(5, 2),
  ALTER COLUMN "tax_rate" SET DEFAULT 0;

ALTER TABLE "purchase_invoice_lines"
  ALTER COLUMN "discount_rate" TYPE DECIMAL(5, 2) USING "discount_rate"::numeric(5, 2);

ALTER TABLE "purchase_order_line_taxes"
  ALTER COLUMN "percentage" TYPE DECIMAL(5, 2) USING "percentage"::numeric(5, 2);

ALTER TABLE "product_categories"
  ALTER COLUMN "min_margin_percent" TYPE DECIMAL(5, 2) USING "min_margin_percent"::numeric(5, 2);

ALTER TABLE "products"
  ALTER COLUMN "min_margin_percent" TYPE DECIMAL(5, 2) USING "min_margin_percent"::numeric(5, 2);

ALTER TABLE "products"
  ALTER COLUMN "rate" TYPE DECIMAL(5, 2) USING "rate"::numeric(5, 2);

ALTER TABLE "sales_order_lines"
  ALTER COLUMN "min_margin_percent" TYPE DECIMAL(5, 2) USING "min_margin_percent"::numeric(5, 2);

ALTER TABLE "payment_methods"
  ALTER COLUMN "commission_rate" TYPE DECIMAL(5, 2) USING "commission_rate"::numeric(5, 2);

ALTER TABLE "sales_invoices"
  ALTER COLUMN "commission_rate" TYPE DECIMAL(5, 2) USING "commission_rate"::numeric(5, 2);

ALTER TABLE "sales_commissions"
  ALTER COLUMN "commission_rate" TYPE DECIMAL(5, 2) USING "commission_rate"::numeric(5, 2);

ALTER TABLE "purchase_orders"
  ALTER COLUMN "global_discount_rate" TYPE DECIMAL(5, 2) USING "global_discount_rate"::numeric(5, 2),
  ALTER COLUMN "global_discount_rate" SET DEFAULT 0;

--
-- Group B: Tipo de cambio -> Decimal @db.Decimal(15, 6)
--

ALTER TABLE "currency_rates"
  ALTER COLUMN "rate" TYPE DECIMAL(15, 6) USING "rate"::numeric(15, 6),
  ALTER COLUMN "rate" SET DEFAULT 0;

ALTER TABLE "currency_base_changes"
  ALTER COLUMN "rate" TYPE DECIMAL(15, 6) USING "rate"::numeric(15, 6);

ALTER TABLE "cash_movements"
  ALTER COLUMN "exchange_rate" TYPE DECIMAL(15, 6) USING "exchange_rate"::numeric(15, 6),
  ALTER COLUMN "exchange_rate" SET DEFAULT 1;

ALTER TABLE "payment_lines"
  ALTER COLUMN "exchange_rate" TYPE DECIMAL(15, 6) USING "exchange_rate"::numeric(15, 6),
  ALTER COLUMN "exchange_rate" SET DEFAULT 1;

ALTER TABLE "sales_orders"
  ALTER COLUMN "exchange_rate" TYPE DECIMAL(15, 6) USING "exchange_rate"::numeric(15, 6);

ALTER TABLE "advance_payments"
  ALTER COLUMN "exchange_rate_applied" TYPE DECIMAL(15, 6) USING "exchange_rate_applied"::numeric(15, 6);

ALTER TABLE "sales_invoices"
  ALTER COLUMN "currency_rate" TYPE DECIMAL(15, 6) USING "currency_rate"::numeric(15, 6);

--
-- Group C: Cantidades / factores UoM / umbrales -> Decimal @db.Decimal(18, 6)
--

ALTER TABLE "document_lines"
  ALTER COLUMN "purchase_conversion_factor" TYPE DECIMAL(18, 6) USING "purchase_conversion_factor"::numeric(18, 6);

ALTER TABLE "purchase_invoice_lines"
  ALTER COLUMN "quantity" TYPE DECIMAL(18, 6) USING "quantity"::numeric(18, 6);

ALTER TABLE "purchase_invoice_lines"
  ALTER COLUMN "matched_quantity" TYPE DECIMAL(18, 6) USING "matched_quantity"::numeric(18, 6);

ALTER TABLE "products"
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(18, 6) USING "conversion_factor"::numeric(18, 6);

ALTER TABLE "products"
  ALTER COLUMN "min_stock" TYPE DECIMAL(18, 6) USING "min_stock"::numeric(18, 6),
  ALTER COLUMN "min_stock" SET DEFAULT 0;

ALTER TABLE "products"
  ALTER COLUMN "max_stock" TYPE DECIMAL(18, 6) USING "max_stock"::numeric(18, 6);

ALTER TABLE "products"
  ALTER COLUMN "reorder_point" TYPE DECIMAL(18, 6) USING "reorder_point"::numeric(18, 6),
  ALTER COLUMN "reorder_point" SET DEFAULT 0;

ALTER TABLE "supplier_product_prices"
  ALTER COLUMN "min_quantity" TYPE DECIMAL(18, 6) USING "min_quantity"::numeric(18, 6);

ALTER TABLE "stock_lots"
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(18, 6) USING "conversion_factor"::numeric(18, 6);

ALTER TABLE "sales_order_lines"
  ALTER COLUMN "quantity" TYPE DECIMAL(18, 6) USING "quantity"::numeric(18, 6),
  ALTER COLUMN "quantity" SET DEFAULT 1;

ALTER TABLE "sales_price_list_items"
  ALTER COLUMN "min_quantity" TYPE DECIMAL(18, 6) USING "min_quantity"::numeric(18, 6);

ALTER TABLE "price_revision_items"
  ALTER COLUMN "conversion_factor" TYPE DECIMAL(18, 6) USING "conversion_factor"::numeric(18, 6);

ALTER TABLE "price_revision_items"
  ALTER COLUMN "min_quantity" TYPE DECIMAL(18, 6) USING "min_quantity"::numeric(18, 6);

ALTER TABLE "production_entry_lines"
  ALTER COLUMN "quantity" TYPE DECIMAL(18, 6) USING "quantity"::numeric(18, 6);

ALTER TABLE "reorder_points"
  ALTER COLUMN "min_quantity" TYPE DECIMAL(18, 6) USING "min_quantity"::numeric(18, 6);

ALTER TABLE "reorder_points"
  ALTER COLUMN "max_quantity" TYPE DECIMAL(18, 6) USING "max_quantity"::numeric(18, 6);