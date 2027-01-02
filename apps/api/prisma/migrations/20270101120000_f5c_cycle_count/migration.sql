-- Add new values to StockMovementReason enum
ALTER TYPE "StockMovementReason" ADD VALUE IF NOT EXISTS 'CYCLE_COUNT_IN';
ALTER TYPE "StockMovementReason" ADD VALUE IF NOT EXISTS 'CYCLE_COUNT_OUT';

-- Create new enums if they don't exist (idempotent)
DO $$
BEGIN
    CREATE TYPE "CycleCountStatus" AS ENUM ('DRAFT', 'COUNTED', 'POSTED', 'CANCELLED');
    EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
    CREATE TYPE "CycleCountReason" AS ENUM ('PHYSICAL_COUNT', 'SHRINKAGE', 'FOUND_OVERAGE', 'DAMAGE', 'EXPIRED', 'AUDIT_CORRECTION');
    EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

-- Create the cycle_counts table
CREATE TABLE IF NOT EXISTS "cycle_counts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "warehouse_id" UUID,
    "status" "CycleCountStatus" NOT NULL DEFAULT 'DRAFT',
    "reason" "CycleCountReason" NOT NULL,
    "notes" TEXT,
    "counted_at" TIMESTAMP(3),
    "counted_by_id" UUID,
    "posted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cycle_counts_pkey" PRIMARY KEY ("id")
);

-- Create index on cycle_counts
CREATE INDEX IF NOT EXISTS "cycle_counts_tenant_id_status_idx" ON "cycle_counts"("tenant_id", "status");

-- Create the cycle_count_lines table
CREATE TABLE IF NOT EXISTS "cycle_count_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "cycle_count_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "lot_id" UUID,
    "system_quantity" DECIMAL(18, 6) NOT NULL DEFAULT 0,
    "counted_quantity" DECIMAL(18, 6) NOT NULL DEFAULT 0,
    "variance" DECIMAL(18, 6) NOT NULL DEFAULT 0,
    "line_reason" "CycleCountReason",
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cycle_count_lines_pkey" PRIMARY KEY ("id")
);

-- Create index on cycle_count_lines
CREATE INDEX IF NOT EXISTS "cycle_count_lines_tenant_id_cycle_count_id_idx" ON "cycle_count_lines"("tenant_id", "cycle_count_id");

-- Add foreign keys
ALTER TABLE "cycle_counts" ADD CONSTRAINT "cycle_counts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cycle_counts" ADD CONSTRAINT "cycle_counts_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "cycle_count_lines" ADD CONSTRAINT "cycle_count_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cycle_count_lines" ADD CONSTRAINT "cycle_count_lines_cycle_count_id_fkey" FOREIGN KEY ("cycle_count_id") REFERENCES "cycle_counts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "cycle_count_lines" ADD CONSTRAINT "cycle_count_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;