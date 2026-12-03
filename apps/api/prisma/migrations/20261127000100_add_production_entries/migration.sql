CREATE TYPE "ProductionEntryKind" AS ENUM ('CONSUMPTION', 'OUTPUT');
CREATE TYPE "ProductionEntryStatus" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');

CREATE TABLE "production_entries" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "warehouse_id" UUID NOT NULL,
  "kind" "ProductionEntryKind" NOT NULL,
  "status" "ProductionEntryStatus" NOT NULL DEFAULT 'DRAFT',
  "notes" TEXT,
  "operation_key" TEXT,
  "posted_at" TIMESTAMP(3),
  "posted_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "production_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "production_entry_lines" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "entry_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "quantity" DOUBLE PRECISION NOT NULL,
  "unit_cost" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "production_entry_lines_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "production_entries_tenant_id_operation_key_key"
  ON "production_entries" ("tenant_id", "operation_key");
CREATE INDEX "production_entries_tenant_id_kind_status_idx"
  ON "production_entries" ("tenant_id", "kind", "status");
CREATE INDEX "production_entries_tenant_id_created_at_idx"
  ON "production_entries" ("tenant_id", "created_at" DESC);
CREATE INDEX "production_entry_lines_tenant_id_entry_id_idx"
  ON "production_entry_lines" ("tenant_id", "entry_id");

ALTER TABLE "production_entries"
  ADD CONSTRAINT "production_entries_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "production_entries_warehouse_id_fkey"
  FOREIGN KEY ("warehouse_id") REFERENCES "warehouses" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "production_entry_lines"
  ADD CONSTRAINT "production_entry_lines_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "production_entry_lines_entry_id_fkey"
  FOREIGN KEY ("entry_id") REFERENCES "production_entries" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "production_entry_lines_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
