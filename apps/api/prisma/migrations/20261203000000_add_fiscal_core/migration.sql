-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "fiscal_driver_key" TEXT;

-- CreateEnum
CREATE TYPE "FiscalDocumentStatus" AS ENUM ('DRAFT', 'SIGNING', 'SUBMITTED', 'AUTHORIZED', 'FAILED');

-- CreateTable
CREATE TABLE "fiscal_documents" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "driver_key" TEXT NOT NULL,
    "status" "FiscalDocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "canonical_payload" JSONB NOT NULL,
    "canonical_hash" TEXT NOT NULL,
    "schema_version" INTEGER NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "operation_id" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "fiscal_number" TEXT,
    "cufe" TEXT,
    "control_number" TEXT,
    "qr_payload" TEXT,
    "metadata" JSONB,
    "last_error" TEXT,
    "issued_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fiscal_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fiscal_artifacts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "fiscal_document_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "uri" TEXT,
    "content" TEXT,
    "checksum_sha256" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fiscal_artifacts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_documents_tenant_id_document_id_key" ON "fiscal_documents"("tenant_id", "document_id");

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_documents_tenant_id_idempotency_key_key" ON "fiscal_documents"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_documents_tenant_id_driver_key_operation_id_key" ON "fiscal_documents"("tenant_id", "driver_key", "operation_id");

-- CreateIndex
CREATE INDEX "fiscal_documents_tenant_id_status_idx" ON "fiscal_documents"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "fiscal_documents_tenant_id_cufe_idx" ON "fiscal_documents"("tenant_id", "cufe");

-- CreateIndex
CREATE INDEX "fiscal_documents_tenant_id_fiscal_number_idx" ON "fiscal_documents"("tenant_id", "fiscal_number");

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_artifacts_fiscal_document_id_kind_checksum_sha256_key" ON "fiscal_artifacts"("fiscal_document_id", "kind", "checksum_sha256");

-- CreateIndex
CREATE INDEX "fiscal_artifacts_tenant_id_kind_idx" ON "fiscal_artifacts"("tenant_id", "kind");

-- AddForeignKey
ALTER TABLE "fiscal_documents" ADD CONSTRAINT "fiscal_documents_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fiscal_documents" ADD CONSTRAINT "fiscal_documents_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fiscal_artifacts" ADD CONSTRAINT "fiscal_artifacts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fiscal_artifacts" ADD CONSTRAINT "fiscal_artifacts_fiscal_document_id_fkey" FOREIGN KEY ("fiscal_document_id") REFERENCES "fiscal_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
