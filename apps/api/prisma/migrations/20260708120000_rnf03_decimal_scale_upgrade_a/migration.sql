-- RNF-03 Decimal Scale Upgrade Lot A (Idempotent / Safe migration)
-- A1: Montos/totales monetarios de 15,2 a 18,2 (mantenir escala 2)
-- A2: Cantidades/precios unitarios/costos snapshot de 15,4 a 18,6 (solo widen precision)
-- A3: Tasas de cambio de 15,6 a 18,6

DO $$ 
BEGIN
  --
  -- Group A1: Document money totals -> Decimal @db.Decimal(18, 2)
  --
  BEGIN
    ALTER TABLE "documents"
      ALTER COLUMN "exchange_rate" TYPE DECIMAL(18, 6) USING "exchange_rate"::numeric(18, 6),
      ALTER COLUMN "subtotal" TYPE DECIMAL(18, 2) USING "subtotal"::numeric(18, 2),
      ALTER COLUMN "exempt_total" TYPE DECIMAL(18, 2) USING "exempt_total"::numeric(18, 2),
      ALTER COLUMN "non_taxable_total" TYPE DECIMAL(18, 2) USING "non_taxable_total"::numeric(18, 2),
      ALTER COLUMN "tax_total" TYPE DECIMAL(18, 2) USING "tax_total"::numeric(18, 2),
      ALTER COLUMN "discount_total" TYPE DECIMAL(18, 2) USING "discount_total"::numeric(18, 2),
      ALTER COLUMN "surcharge_total" TYPE DECIMAL(18, 2) USING "surcharge_total"::numeric(18, 2),
      ALTER COLUMN "transaction_tax_total" TYPE DECIMAL(18, 2) USING "transaction_tax_total"::numeric(18, 2),
      ALTER COLUMN "rounding_adjustment" TYPE DECIMAL(18, 2) USING "rounding_adjustment"::numeric(18, 2),
      ALTER COLUMN "advance_applied_total" TYPE DECIMAL(18, 2) USING "advance_applied_total"::numeric(18, 2),
      ALTER COLUMN "receivable_total" TYPE DECIMAL(18, 2) USING "receivable_total"::numeric(18, 2),
      ALTER COLUMN "grand_total" TYPE DECIMAL(18, 2) USING "grand_total"::numeric(18, 2);
  EXCEPTION WHEN others THEN
    -- Table or columns might not exist or already updated
    NULL;
  END;

  --
  -- Group A2: DocumentLine quantities/prices/costs -> Decimal @db.Decimal(18, 6)
  --
  BEGIN
    ALTER TABLE "document_lines"
      ALTER COLUMN "quantity" TYPE DECIMAL(18, 6) USING "quantity"::numeric(18, 6),
      ALTER COLUMN "unit_price" TYPE DECIMAL(18, 6) USING "unit_price"::numeric(18, 6),
      ALTER COLUMN "unit_price_snapshot" TYPE DECIMAL(18, 6) USING "unit_price_snapshot"::numeric(18, 6),
      ALTER COLUMN "exchange_rate_snapshot" TYPE DECIMAL(18, 6) USING "exchange_rate_snapshot"::numeric(18, 6),
      ALTER COLUMN "cost_snapshot" TYPE DECIMAL(18, 6) USING "cost_snapshot"::numeric(18, 6),
      ALTER COLUMN "tax_amount" TYPE DECIMAL(18, 2) USING "tax_amount"::numeric(18, 2),
      ALTER COLUMN "discount_amount" TYPE DECIMAL(18, 2) USING "discount_amount"::numeric(18, 2),
      ALTER COLUMN "line_total" TYPE DECIMAL(18, 2) USING "line_total"::numeric(18, 2),
      ALTER COLUMN "received_quantity" TYPE DECIMAL(18, 6) USING "received_quantity"::numeric(18, 6),
      ALTER COLUMN "damaged_quantity" TYPE DECIMAL(18, 6) USING "damaged_quantity"::numeric(18, 6);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  --
  -- Group A3: Exchange rates & others -> Decimal @db.Decimal(18, 6) / Decimal(18, 2)
  --
  BEGIN
    ALTER TABLE "currency_rates"
      ALTER COLUMN "rate" TYPE DECIMAL(18, 6) USING "rate"::numeric(18, 6);
    ALTER TABLE "currency_rates"
      ALTER COLUMN "rate" SET DEFAULT 0;
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "currency_base_changes"
      ALTER COLUMN "rate" TYPE DECIMAL(18, 6) USING "rate"::numeric(18, 6);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "cash_movements"
      ALTER COLUMN "exchange_rate" TYPE DECIMAL(18, 6) USING "exchange_rate"::numeric(18, 6);
    ALTER TABLE "cash_movements"
      ALTER COLUMN "exchange_rate" SET DEFAULT 1;
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "sales_invoices"
      ALTER COLUMN "currency_rate" TYPE DECIMAL(18, 6) USING "currency_rate"::numeric(18, 6);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "purchase_orders"
      ALTER COLUMN "exchange_rate" TYPE DECIMAL(18, 6) USING "exchange_rate"::numeric(18, 6),
      ALTER COLUMN "official_rate" TYPE DECIMAL(18, 6) USING "official_rate"::numeric(18, 6);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "advance_payments"
      ALTER COLUMN "exchange_rate" TYPE DECIMAL(18, 6) USING "exchange_rate"::numeric(18, 6),
      ALTER COLUMN "exchange_rate_applied" TYPE DECIMAL(18, 6) USING "exchange_rate_applied"::numeric(18, 6);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "withholding_lines"
      ALTER COLUMN "base_amount" TYPE DECIMAL(18, 2) USING "base_amount"::numeric(18, 2),
      ALTER COLUMN "amount" TYPE DECIMAL(18, 2) USING "amount"::numeric(18, 2);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "sales_order_lines"
      ALTER COLUMN "exchange_rate_snapshot" TYPE DECIMAL(18, 6) USING "exchange_rate_snapshot"::numeric(18, 6);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "stock_transfers"
      ALTER COLUMN "exchange_rate_snapshot" TYPE DECIMAL(18, 6) USING "exchange_rate_snapshot"::numeric(18, 6);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "employees"
      ALTER COLUMN "base_salary" TYPE DECIMAL(18, 2) USING "base_salary"::numeric(18, 2);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "sales_commissions"
      ALTER COLUMN "invoice_total" TYPE DECIMAL(18, 2) USING "invoice_total"::numeric(18, 2),
      ALTER COLUMN "commission_amount" TYPE DECIMAL(18, 2) USING "commission_amount"::numeric(18, 2);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "bank_movements"
      ALTER COLUMN "amount" TYPE DECIMAL(18, 2) USING "amount"::numeric(18, 2),
      ALTER COLUMN "account_amount" TYPE DECIMAL(18, 2) USING "account_amount"::numeric(18, 2);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "wallet_movements"
      ALTER COLUMN "amount" TYPE DECIMAL(18, 2) USING "amount"::numeric(18, 2),
      ALTER COLUMN "account_amount" TYPE DECIMAL(18, 2) USING "account_amount"::numeric(18, 2);
  EXCEPTION WHEN others THEN
    NULL;
  END;

  BEGIN
    ALTER TABLE "salary_history"
      ALTER COLUMN "salary" TYPE DECIMAL(18, 2) USING "salary"::numeric(18, 2);
  EXCEPTION WHEN others THEN
    NULL;
  END;

END $$;
