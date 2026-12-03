-- CreateEnum
CREATE TYPE "TaxLiability" AS ENUM ('GRAVADO', 'EXENTO', 'NO_SUJETO');

-- CreateEnum
CREATE TYPE "TaxCalculationBase" AS ENUM ('LINE_NET', 'SUBTOTAL', 'CURRENCY_PAYMENT');

-- CreateEnum
CREATE TYPE "ProductPricingMode" AS ENUM ('FIJO', 'POR_HORA', 'POR_UNIDAD');

-- CreateEnum
CREATE TYPE "ProductionCostEstimateSource" AS ENUM ('CONSUMPTION_WEIGHTED', 'PRODUCT_COST', 'MANUAL_ESTIMATE');

-- CreateEnum
CREATE TYPE "AdvancePaymentStatus" AS ENUM ('PENDING', 'APPLIED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReceivableStatus" AS ENUM ('OPEN', 'PARTIAL', 'PAID', 'CANCELLED');

-- AlterEnum
ALTER TYPE "ProductionEntryKind" ADD VALUE 'SHRINKAGE';

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "advance_applied_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "exempt_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "non_taxable_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "receivable_total" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "source_order_id" UUID;

-- AlterTable
ALTER TABLE "document_lines" ADD COLUMN     "approved_by_user_id" UUID,
ADD COLUMN     "cost_snapshot" DECIMAL(15,4),
ADD COLUMN     "exchange_rate_snapshot" DECIMAL(15,6),
ADD COLUMN     "margin_check_passed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "min_margin_percent" DECIMAL(5,2),
ADD COLUMN     "price_currency" CHAR(3),
ADD COLUMN     "price_list_id" UUID,
ADD COLUMN     "price_override_reason" TEXT,
ADD COLUMN     "tax_liability" "TaxLiability",
ADD COLUMN     "unit_price_snapshot" DECIMAL(15,4);

-- AlterTable
ALTER TABLE "product_categories" ADD COLUMN     "default_tax_id" UUID,
ADD COLUMN     "min_margin_percent" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "min_margin_percent" DOUBLE PRECISION,
ADD COLUMN     "pricing_mode" "ProductPricingMode" NOT NULL DEFAULT 'FIJO',
ADD COLUMN     "rate" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "fiscal_cutoff_time" CHAR(5),
ADD COLUMN     "tax_regime_id" UUID,
ADD COLUMN     "timezone" TEXT;

-- AlterTable
ALTER TABLE "localization_taxes" ADD COLUMN     "calculation_base" "TaxCalculationBase" NOT NULL DEFAULT 'LINE_NET',
ADD COLUMN     "code" TEXT,
ADD COLUMN     "exempt_reason" TEXT,
ADD COLUMN     "liability" "TaxLiability" NOT NULL DEFAULT 'GRAVADO',
ADD COLUMN     "superseded_by_id" UUID,
ADD COLUMN     "tax_regime_id" UUID,
ADD COLUMN     "valid_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "valid_to" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "sales_orders" ADD COLUMN     "advance_applied_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "operation_id" TEXT,
ADD COLUMN     "price_list_id" UUID,
ADD COLUMN     "receivable_total" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "sales_order_lines" ADD COLUMN     "approved_by_user_id" UUID,
ADD COLUMN     "cost_snapshot" DOUBLE PRECISION,
ADD COLUMN     "exchange_rate_snapshot" DECIMAL(15,6),
ADD COLUMN     "margin_check_passed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "min_margin_percent" DOUBLE PRECISION,
ADD COLUMN     "price_currency" CHAR(3),
ADD COLUMN     "price_list_id" UUID,
ADD COLUMN     "price_override_reason" TEXT,
ADD COLUMN     "unit_price_snapshot" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "production_entries" ADD COLUMN     "batch_code" TEXT,
ADD COLUMN     "reason_note" TEXT;

-- AlterTable
ALTER TABLE "production_entry_lines" ADD COLUMN     "approved_by_user_id" UUID,
ADD COLUMN     "batch_code" TEXT,
ADD COLUMN     "cost_estimate_source" "ProductionCostEstimateSource";

-- CreateTable
CREATE TABLE "tax_regimes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "name" TEXT NOT NULL,
    "default_tax_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tax_regimes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_price_lists" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "branch_id" UUID,
    "valid_from" TIMESTAMP(3),
    "valid_to" TIMESTAMP(3),
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_price_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_price_list_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "price_list_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "min_quantity" DOUBLE PRECISION,
    "valid_from" TIMESTAMP(3),
    "valid_to" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_price_list_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "advance_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sales_order_id" UUID NOT NULL,
    "payment_method_id" UUID,
    "currency" CHAR(3) NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "exchange_rate_applied" DOUBLE PRECISION,
    "paid_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "operation_id" TEXT,
    "status" "AdvancePaymentStatus" NOT NULL DEFAULT 'PENDING',
    "applied_to_document_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "advance_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receivables" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "sales_order_id" UUID,
    "original_amount" DOUBLE PRECISION NOT NULL,
    "balance" DOUBLE PRECISION NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "due_date" TIMESTAMP(3),
    "status" "ReceivableStatus" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receivables_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tax_regimes_tenant_id_code_key" ON "tax_regimes"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "sales_price_lists_tenant_id_is_active_valid_from_idx" ON "sales_price_lists"("tenant_id", "is_active", "valid_from");

-- CreateIndex
CREATE UNIQUE INDEX "sales_price_lists_tenant_id_name_key" ON "sales_price_lists"("tenant_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "sales_price_list_items_price_list_id_product_id_min_quantit_key" ON "sales_price_list_items"("price_list_id", "product_id", "min_quantity");

-- CreateIndex
CREATE INDEX "advance_payments_sales_order_id_status_idx" ON "advance_payments"("sales_order_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "advance_payments_tenant_id_operation_id_key" ON "advance_payments"("tenant_id", "operation_id");

-- CreateIndex
CREATE INDEX "receivables_tenant_id_customer_id_status_idx" ON "receivables"("tenant_id", "customer_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "receivables_tenant_id_document_id_key" ON "receivables"("tenant_id", "document_id");

-- CreateIndex
CREATE INDEX "localization_taxes_tenant_id_code_valid_from_idx" ON "localization_taxes"("tenant_id", "code", "valid_from");

-- CreateIndex
CREATE INDEX "localization_taxes_tenant_id_country_is_active_valid_from_idx" ON "localization_taxes"("tenant_id", "country", "is_active", "valid_from");

-- CreateIndex
CREATE UNIQUE INDEX "sales_orders_tenant_id_operation_id_key" ON "sales_orders"("tenant_id", "operation_id");

-- AddForeignKey
ALTER TABLE "document_lines" ADD CONSTRAINT "document_lines_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "sales_price_lists"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_default_tax_id_fkey" FOREIGN KEY ("default_tax_id") REFERENCES "localization_taxes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_tax_regime_id_fkey" FOREIGN KEY ("tax_regime_id") REFERENCES "tax_regimes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "localization_taxes" ADD CONSTRAINT "localization_taxes_tax_regime_id_fkey" FOREIGN KEY ("tax_regime_id") REFERENCES "tax_regimes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "localization_taxes" ADD CONSTRAINT "localization_taxes_superseded_by_id_fkey" FOREIGN KEY ("superseded_by_id") REFERENCES "localization_taxes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_regimes" ADD CONSTRAINT "tax_regimes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_regimes" ADD CONSTRAINT "tax_regimes_default_tax_id_fkey" FOREIGN KEY ("default_tax_id") REFERENCES "localization_taxes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "sales_price_lists"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_lines" ADD CONSTRAINT "sales_order_lines_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "sales_price_lists"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_price_lists" ADD CONSTRAINT "sales_price_lists_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_price_list_items" ADD CONSTRAINT "sales_price_list_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_price_list_items" ADD CONSTRAINT "sales_price_list_items_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "sales_price_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_price_list_items" ADD CONSTRAINT "sales_price_list_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "advance_payments" ADD CONSTRAINT "advance_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "advance_payments" ADD CONSTRAINT "advance_payments_sales_order_id_fkey" FOREIGN KEY ("sales_order_id") REFERENCES "sales_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivables" ADD CONSTRAINT "receivables_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivables" ADD CONSTRAINT "receivables_sales_order_id_fkey" FOREIGN KEY ("sales_order_id") REFERENCES "sales_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

