UPDATE documents SET currency = 'VES' WHERE currency = 'VED';
UPDATE tenants SET base_currency = 'VES' WHERE base_currency = 'VED';
UPDATE payment_methods SET currency = 'VES' WHERE currency = 'VED';
UPDATE cash_movements SET currency = 'VES' WHERE currency = 'VED';
UPDATE sales_orders SET currency = 'VES' WHERE currency = 'VED';
UPDATE sales_invoices SET currency = 'VES' WHERE currency = 'VED';
UPDATE purchase_invoices SET currency = 'VES' WHERE currency = 'VED';
UPDATE purchase_invoices SET base_currency = 'VES' WHERE base_currency = 'VED';
UPDATE price_lists SET currency = 'VES' WHERE currency = 'VED';
UPDATE bank_accounts SET currency = 'VES' WHERE currency = 'VED';

DELETE FROM currency_rates cr
USING currency_rates ves
WHERE cr.from_currency = 'VED'
  AND ves.from_currency = 'VES'
  AND ves.to_currency = cr.to_currency
  AND ves.tenant_id = cr.tenant_id
  AND ves.date = cr.date;

DELETE FROM currency_rates cr
USING currency_rates ves
WHERE cr.to_currency = 'VED'
  AND ves.to_currency = 'VES'
  AND ves.from_currency = cr.from_currency
  AND ves.tenant_id = cr.tenant_id
  AND ves.date = cr.date;

UPDATE currency_rates SET from_currency = 'VES' WHERE from_currency = 'VED';
UPDATE currency_rates SET to_currency = 'VES' WHERE to_currency = 'VED';

ALTER TABLE documents ALTER COLUMN currency SET DEFAULT 'VES';
ALTER TABLE tenants ALTER COLUMN base_currency SET DEFAULT 'VES';
ALTER TABLE payment_methods ALTER COLUMN currency SET DEFAULT 'VES';
ALTER TABLE cash_movements ALTER COLUMN currency SET DEFAULT 'VES';
ALTER TABLE sales_orders ALTER COLUMN currency SET DEFAULT 'VES';
ALTER TABLE sales_invoices ALTER COLUMN currency SET DEFAULT 'VES';
ALTER TABLE price_lists ALTER COLUMN currency SET DEFAULT 'VES';
ALTER TABLE bank_accounts ALTER COLUMN currency SET DEFAULT 'VES';
