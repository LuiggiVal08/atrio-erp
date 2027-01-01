DO $$ BEGIN
  CREATE TYPE "ProductItemType" AS ENUM ('GOODS', 'SERVICE', 'BUNDLE', 'ASSET', 'INTERNAL_SUPPLY');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "item_type" "ProductItemType" NOT NULL DEFAULT 'GOODS',
  ADD COLUMN IF NOT EXISTS "storage_unit" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "sale_unit" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "purchase_conversion_factor" DECIMAL(18, 6),
  ADD COLUMN IF NOT EXISTS "sale_conversion_factor" DECIMAL(18, 6);

UPDATE "products"
  SET "item_type" = 'SERVICE'::"ProductItemType"
  WHERE "item_type" = 'GOODS'::"ProductItemType"
    AND ("is_service" = true);

ALTER TABLE "sales_price_lists"
  ADD COLUMN IF NOT EXISTS "segment" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "priority" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "sales_price_lists_tenant_id_is_active_priority_idx"
  ON "sales_price_lists"("tenant_id", "is_active", "priority");
