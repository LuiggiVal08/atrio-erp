-- Add deletedAt to sales_orders (SalesOrder)
ALTER TABLE "sales_orders" ADD COLUMN "deleted_at" TIMESTAMP(3);

-- Add deletedAt to sales_invoices (SalesInvoice)
ALTER TABLE "sales_invoices" ADD COLUMN "deleted_at" TIMESTAMP(3);

-- Add deletedAt to sales_order_lines (SalesOrderLine)
ALTER TABLE "sales_order_lines" ADD COLUMN "deleted_at" TIMESTAMP(3);

-- Add deletedAt to purchase_orders (PurchaseOrder)
ALTER TABLE "purchase_orders" ADD COLUMN "deleted_at" TIMESTAMP(3);

-- Add deletedAt to purchase_returns (PurchaseReturn)
ALTER TABLE "purchase_returns" ADD COLUMN "deleted_at" TIMESTAMP(3);

-- Create index for soft-delete queries on sales_orders
CREATE INDEX "idx_sales_orders_deleted_at" ON "sales_orders"("deleted_at") WHERE "deleted_at" IS NOT NULL;

-- Create index for soft-delete queries on sales_invoices
CREATE INDEX "idx_sales_invoices_deleted_at" ON "sales_invoices"("deleted_at") WHERE "deleted_at" IS NOT NULL;

-- Add deletedAt to sales_returns (was missing from migration, schema already has the column)
ALTER TABLE "sales_returns" ADD COLUMN "deleted_at" TIMESTAMP(3);

-- Create index for soft-delete queries on sales_returns
CREATE INDEX "idx_sales_returns_deleted_at" ON "sales_returns"("deleted_at") WHERE "deleted_at" IS NOT NULL;

-- Create index for soft-delete queries on sales_order_lines
CREATE INDEX "idx_sales_order_lines_deleted_at" ON "sales_order_lines"("deleted_at") WHERE "deleted_at" IS NOT NULL;

-- Create index for soft-delete queries on purchase_orders
CREATE INDEX "idx_purchase_orders_deleted_at" ON "purchase_orders"("deleted_at") WHERE "deleted_at" IS NOT NULL;

-- Create index for soft-delete queries on purchase_returns
CREATE INDEX "idx_purchase_returns_deleted_at" ON "purchase_returns"("deleted_at") WHERE "deleted_at" IS NOT NULL;