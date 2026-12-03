-- Supplier commercial relationships: product-supplier commercial terms, supplier brands and default currency

ALTER TABLE "product_suppliers"
    ADD COLUMN "unit_cost" DECIMAL(14,2),
    ADD COLUMN "last_cost" DECIMAL(14,2),
    ADD COLUMN "lead_time_days" INTEGER,
    ADD COLUMN "is_primary" BOOLEAN NOT NULL DEFAULT false;

UPDATE "product_suppliers" AS ps
SET "is_primary" = true
FROM "products" AS p
WHERE ps."product_id" = p."id"
  AND ps."partner_id" = p."primary_supplier_id";

CREATE UNIQUE INDEX "product_suppliers_one_primary_per_product"
    ON "product_suppliers"("product_id") WHERE "is_primary" = true;

CREATE INDEX "product_suppliers_product_id_is_primary_idx"
    ON "product_suppliers"("product_id", "is_primary");

ALTER TABLE "partners"
    ADD COLUMN "default_currency" CHAR(3);

CREATE TABLE "supplier_brands" (
    "partner_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "supplier_brands_pkey" PRIMARY KEY ("partner_id","brand_id"),
    CONSTRAINT "supplier_brands_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "supplier_brands_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "product_brands"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "supplier_brands_brand_id_idx" ON "supplier_brands"("brand_id");
