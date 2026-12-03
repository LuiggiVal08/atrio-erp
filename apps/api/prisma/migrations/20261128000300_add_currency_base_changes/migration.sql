CREATE TABLE "currency_base_changes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "from_currency" CHAR(3) NOT NULL,
    "to_currency" CHAR(3) NOT NULL,
    "pivot_currency" CHAR(3),
    "rate" DOUBLE PRECISION NOT NULL,
    "rate_usages" JSONB NOT NULL,
    "affected_counts" JSONB NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "currency_base_changes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "currency_base_changes_tenant_id_created_at_idx"
    ON "currency_base_changes"("tenant_id", "created_at");

ALTER TABLE "currency_base_changes"
    ADD CONSTRAINT "currency_base_changes_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
