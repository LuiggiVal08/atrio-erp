CREATE TABLE IF NOT EXISTS "notifications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "category" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "title_key" TEXT NOT NULL,
  "params" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "entity_type" TEXT,
  "entity_id" UUID,
  "action_route" TEXT,
  "dedupe_key" TEXT NOT NULL,
  "severity" TEXT NOT NULL DEFAULT 'WARNING',
  "due_at" TIMESTAMP(3),
  "amount" DOUBLE PRECISION,
  "currency" CHAR(3),
  "read_by_user_ids" TEXT[] NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_tenant_id_dedupe_key_key') THEN
    ALTER TABLE "notifications" ADD CONSTRAINT "notifications_tenant_id_dedupe_key_key" UNIQUE ("tenant_id", "dedupe_key");
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "notifications_tenant_category_created_at_idx" ON "notifications" ("tenant_id", "category", "created_at" DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_tenant_id_fkey') THEN
    ALTER TABLE "notifications" ADD CONSTRAINT "notifications_tenant_id_fkey"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
