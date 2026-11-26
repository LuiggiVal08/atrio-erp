CREATE TABLE IF NOT EXISTS "document_sequences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "scope_key" TEXT NOT NULL,
    "next_value" INTEGER NOT NULL DEFAULT 2,

    CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "document_sequences_tenant_id_scope_key_key"
    ON "document_sequences" ("tenant_id", "scope_key");

ALTER TABLE "document_sequences"
    ADD CONSTRAINT "document_sequences_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "document_sequences" ("id", "tenant_id", "scope_key", "next_value")
SELECT gen_random_uuid(), s.tenant_id, s.scope_key, s.max_seq + 1
FROM (
    SELECT
        tenant_id,
        split_part(document_number, '-', 1) AS scope_key,
        MAX(regexp_replace(document_number, '^.*-([0-9]+)$', '\1')::int) AS max_seq
    FROM documents
    WHERE document_number ~ '-[0-9]+$'
    GROUP BY tenant_id, split_part(document_number, '-', 1)
) AS s
ON CONFLICT ("tenant_id", "scope_key") DO NOTHING;
