CREATE TABLE IF NOT EXISTS "operation_idempotency" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "operation_type" TEXT NOT NULL,
    "operation_id" TEXT NOT NULL,
    "payload_hash" TEXT NOT NULL,
    "result_ref" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operation_idempotency_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "operation_idempotency_tenant_id_operation_type_operation_id_key"
    ON "operation_idempotency" ("tenant_id", "operation_type", "operation_id");

ALTER TABLE "operation_idempotency"
    ADD CONSTRAINT "operation_idempotency_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
