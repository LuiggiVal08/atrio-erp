-- CreateEnum
CREATE TYPE "SupplierPriceSource" AS ENUM ('MANUAL', 'INVOICE');

-- CreateTable
CREATE TABLE "supplier_product_prices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "unit_cost" DECIMAL(14,2) NOT NULL,
    "min_quantity" DOUBLE PRECISION,
    "valid_from" TIMESTAMP(3) NOT NULL,
    "valid_to" TIMESTAMP(3),
    "last_purchase_date" TIMESTAMP(3),
    "source" "SupplierPriceSource" NOT NULL DEFAULT 'MANUAL',
    "created_by" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplier_product_prices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_product_prices_tenant_id_product_id_is_active_vali_idx" ON "supplier_product_prices"("tenant_id", "product_id", "is_active", "valid_from");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_product_prices_tenant_id_supplier_id_product_id_cu_key" ON "supplier_product_prices"("tenant_id", "supplier_id", "product_id", "currency");

-- AddForeignKey
ALTER TABLE "supplier_product_prices" ADD CONSTRAINT "supplier_product_prices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_product_prices" ADD CONSTRAINT "supplier_product_prices_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_product_prices" ADD CONSTRAINT "supplier_product_prices_tenant_id_product_id_fkey" FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

