-- Add FIFO valuation method and warehouse/valuation tracking to product_cost_history
ALTER TYPE "ProductValuationMethod" ADD VALUE IF NOT EXISTS 'FIFO';

ALTER TABLE "product_cost_history" ADD COLUMN IF NOT EXISTS "warehouse_id" UUID;
ALTER TABLE "product_cost_history" ADD COLUMN IF NOT EXISTS "valuation_method" "ProductValuationMethod";

-- Add index for FIFO valuation method queries
CREATE INDEX IF NOT EXISTS "product_cost_history_valuation_method_idx" ON "product_cost_history" ("valuation_method");
CREATE INDEX IF NOT EXISTS "product_cost_history_warehouse_id_idx" ON "product_cost_history" ("warehouse_id");