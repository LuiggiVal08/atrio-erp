CREATE TABLE "cash_session_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "cash_register_id" UUID NOT NULL,
    "type" VARCHAR(2) NOT NULL,
    "number" VARCHAR(64),
    "sequence" INTEGER,
    "base_currency" VARCHAR(8) NOT NULL,
    "expected_base" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "counted_base" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "difference_base" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "has_discrepancy" BOOLEAN NOT NULL DEFAULT false,
    "requires_approval" BOOLEAN NOT NULL DEFAULT false,
    "snapshot" JSONB NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_session_reports_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cash_session_reports_tenant_id_cash_register_id_type_sequence_key"
    ON "cash_session_reports" ("tenant_id", "cash_register_id", "type", "sequence");
CREATE INDEX "cash_session_reports_tenant_id_session_id_type_created_at_idx"
    ON "cash_session_reports" ("tenant_id", "session_id", "type", "created_at" DESC);

ALTER TABLE "cash_session_reports" ADD CONSTRAINT "cash_session_reports_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cash_session_reports" ADD CONSTRAINT "cash_session_reports_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "pos_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "cash_session_reports" ADD CONSTRAINT "cash_session_reports_cash_register_id_fkey"
    FOREIGN KEY ("cash_register_id") REFERENCES "cash_registers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
