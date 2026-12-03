-- Normalize legacy purchase order currency code to ISO 4217 VES.
UPDATE purchase_orders SET currency = 'VES' WHERE currency = 'VED';

ALTER TABLE purchase_orders ALTER COLUMN currency SET DEFAULT 'VES';
