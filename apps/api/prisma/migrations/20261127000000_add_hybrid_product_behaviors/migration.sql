CREATE TYPE "ProductInventoryBehavior" AS ENUM ('RESALE', 'INPUT', 'ELABORATED', 'SERVICE');

ALTER TABLE "products"
  ADD COLUMN "inventory_behavior" "ProductInventoryBehavior" NOT NULL DEFAULT 'RESALE',
  ADD COLUMN "block_on_no_stock" BOOLEAN NOT NULL DEFAULT true;

UPDATE "products"
  SET "inventory_behavior" = 'SERVICE'
  WHERE "is_service" = true;

CREATE INDEX "products_tenant_id_inventory_behavior_idx"
  ON "products" ("tenant_id", "inventory_behavior");
