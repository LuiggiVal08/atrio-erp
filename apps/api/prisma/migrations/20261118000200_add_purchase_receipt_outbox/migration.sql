ALTER TABLE "document_lines"
  ADD COLUMN IF NOT EXISTS "damaged_quantity" DECIMAL(15, 4) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "outbox_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "dedupe_key" TEXT NOT NULL,
  "event_type" TEXT NOT NULL,
  "aggregate_id" UUID NOT NULL,
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processed_at" TIMESTAMP(3),
  "last_error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "outbox_events_dedupe_key_key" UNIQUE ("dedupe_key")
);

CREATE INDEX IF NOT EXISTS "outbox_events_status_available_at_idx"
  ON "outbox_events"("status", "available_at");

CREATE INDEX IF NOT EXISTS "outbox_events_tenant_event_idx"
  ON "outbox_events"("tenant_id", "event_type");

ALTER TABLE "outbox_events"
  ADD CONSTRAINT "outbox_events_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
