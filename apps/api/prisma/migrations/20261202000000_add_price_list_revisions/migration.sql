CREATE TABLE "price_revisions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "price_list_id" UUID NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "currency" VARCHAR(8) NOT NULL,
    "valid_from" TIMESTAMP(3),
    "valid_to" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "supersedes_id" UUID,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_revisions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "price_revision_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "revision_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_price" DOUBLE PRECISION NOT NULL,
    "purchase_unit" TEXT NOT NULL,
    "conversion_factor" DOUBLE PRECISION NOT NULL,
    "min_quantity" DOUBLE PRECISION,
    "base_unit_cost" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_revision_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "price_revisions_tenant_id_price_list_id_revision_number_key" ON "price_revisions"("tenant_id", "price_list_id", "revision_number");
CREATE UNIQUE INDEX "price_revisions_supersedes_id_key" ON "price_revisions"("supersedes_id");
CREATE INDEX "price_revisions_tenant_id_price_list_id_is_active_idx" ON "price_revisions"("tenant_id", "price_list_id", "is_active");
CREATE INDEX "price_revisions_tenant_id_currency_is_active_idx" ON "price_revisions"("tenant_id", "currency", "is_active");
CREATE UNIQUE INDEX "price_revision_items_revision_id_product_id_key" ON "price_revision_items"("revision_id", "product_id");
CREATE INDEX "price_revision_items_tenant_id_product_id_idx" ON "price_revision_items"("tenant_id", "product_id");

ALTER TABLE "price_revisions" ADD CONSTRAINT "price_revisions_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "price_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "price_revisions" ADD CONSTRAINT "price_revisions_supersedes_id_fkey" FOREIGN KEY ("supersedes_id") REFERENCES "price_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "price_revision_items" ADD CONSTRAINT "price_revision_items_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "price_revisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "price_revisions" (
    "id", "tenant_id", "price_list_id", "revision_number", "currency",
    "valid_from", "valid_to", "is_active", "created_at"
)
SELECT
    gen_random_uuid(),
    pl."tenant_id",
    pl."id",
    1,
    COALESCE(NULLIF(TRIM(pl."currency"), ''), 'VES')::VARCHAR(8),
    pl."valid_from",
    pl."valid_to",
    pl."is_active",
    pl."created_at"
FROM "price_lists" pl;

INSERT INTO "price_revision_items" (
    "id", "tenant_id", "revision_id", "product_id", "unit_price",
    "purchase_unit", "conversion_factor", "min_quantity", "base_unit_cost", "created_at"
)
SELECT
    gen_random_uuid(),
    pr."tenant_id",
    pr."id",
    li."product_id",
    li."unit_price" * GREATEST(COALESCE(p."conversion_factor", 1), 0.000001),
    COALESCE(NULLIF(p."purchase_unit", ''), NULLIF(p."base_unit", ''), 'unidad'),
    GREATEST(COALESCE(p."conversion_factor", 1), 0.000001),
    NULL,
    li."unit_price",
    li."created_at"
FROM "price_lists" pl
JOIN "price_revisions" pr ON pr."price_list_id" = pl."id" AND pr."revision_number" = 1
JOIN "price_list_items" li ON li."price_list_id" = pl."id"
LEFT JOIN "products" p ON p."id" = li."product_id" AND p."tenant_id" = pl."tenant_id";
