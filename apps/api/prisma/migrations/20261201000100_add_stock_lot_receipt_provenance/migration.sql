ALTER TABLE "stock_lots"
    ADD COLUMN "supplier_id" UUID,
    ADD COLUMN "purchase_order_id" UUID,
    ADD COLUMN "purchase_line_id" UUID,
    ADD COLUMN "purchase_operation_id" TEXT,
    ADD COLUMN "unit_cost" DOUBLE PRECISION,
    ADD COLUMN "currency" VARCHAR(8),
    ADD COLUMN "conversion_factor" DOUBLE PRECISION,
    ADD COLUMN "received_quantity" DOUBLE PRECISION;

CREATE INDEX "stock_lots_tenant_id_supplier_id_idx" ON "stock_lots"("tenant_id", "supplier_id");
CREATE INDEX "stock_lots_tenant_id_purchase_order_id_idx" ON "stock_lots"("tenant_id", "purchase_order_id");
