-- AlterTable
ALTER TABLE "document_lines" ALTER COLUMN "price_currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "withholding_lines" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "purchase_invoices" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8),
ALTER COLUMN "base_currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "tenants" ALTER COLUMN "reference_currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "products" ALTER COLUMN "cost_currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "supplier_product_prices" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "branches" ALTER COLUMN "reference_currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "currency_base_changes" ALTER COLUMN "from_currency" SET DATA TYPE VARCHAR(8),
ALTER COLUMN "to_currency" SET DATA TYPE VARCHAR(8),
ALTER COLUMN "pivot_currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "tenant_currencies" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "branch_currencies" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "partner_payment_currencies" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "cash_register_balances" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "cash_denominations" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "cash_denomination_counts" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "payment_lines" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "services" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "service_bills" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "sales_order_lines" ALTER COLUMN "price_currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "sales_price_lists" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "advance_payments" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "receivables" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "purchase_orders" ALTER COLUMN "base_currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "partners" ALTER COLUMN "default_currency" SET DATA TYPE VARCHAR(8);

-- AlterTable
ALTER TABLE "notifications" ALTER COLUMN "currency" SET DATA TYPE VARCHAR(8);

