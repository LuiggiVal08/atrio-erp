CREATE TABLE IF NOT EXISTS "services" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "branch_id" UUID,
  "partner_id" UUID,
  "currency" CHAR(3) NOT NULL,
  "periodicity" TEXT,
  "default_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "services_tenant_active_idx" ON "services" ("tenant_id", "is_active");

CREATE TABLE IF NOT EXISTS "service_bills" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "service_id" UUID NOT NULL,
  "branch_id" UUID,
  "partner_id" UUID,
  "period" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "currency" CHAR(3) NOT NULL,
  "due_date" TIMESTAMP(3),
  "paid_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "igtf_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "paid_at" TIMESTAMP(3),
  "notes" TEXT,
  "created_by_id" UUID,
  "updated_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "service_bills_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_bills_status_check" CHECK ("status" IN ('PENDING', 'PAID'))
);

CREATE INDEX IF NOT EXISTS "service_bills_status_due_idx" ON "service_bills" ("tenant_id", "status", "due_date");
CREATE INDEX IF NOT EXISTS "service_bills_branch_idx" ON "service_bills" ("tenant_id", "branch_id");
CREATE INDEX IF NOT EXISTS "service_bills_service_idx" ON "service_bills" ("tenant_id", "service_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'services_tenant_id_fkey') THEN
    ALTER TABLE "services" ADD CONSTRAINT "services_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'services_branch_id_fkey') THEN
    ALTER TABLE "services" ADD CONSTRAINT "services_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'services_partner_id_fkey') THEN
    ALTER TABLE "services" ADD CONSTRAINT "services_partner_id_fkey"
      FOREIGN KEY ("partner_id") REFERENCES "partners" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_bills_tenant_id_fkey') THEN
    ALTER TABLE "service_bills" ADD CONSTRAINT "service_bills_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_bills_service_id_fkey') THEN
    ALTER TABLE "service_bills" ADD CONSTRAINT "service_bills_service_id_fkey"
      FOREIGN KEY ("service_id") REFERENCES "services" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_bills_branch_id_fkey') THEN
    ALTER TABLE "service_bills" ADD CONSTRAINT "service_bills_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_bills_partner_id_fkey') THEN
    ALTER TABLE "service_bills" ADD CONSTRAINT "service_bills_partner_id_fkey"
      FOREIGN KEY ("partner_id") REFERENCES "partners" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
