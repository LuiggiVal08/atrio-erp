-- CreateEnum
CREATE TYPE "InvoiceScanStatus" AS ENUM ('PENDING', 'PROCESSING', 'READY_FOR_REVIEW', 'FAILED', 'APPLIED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "InvoiceScanSourceType" AS ENUM ('INVOICE', 'RECEIPT');

-- CreateTable
CREATE TABLE "invoice_scans" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "status" "InvoiceScanStatus" NOT NULL DEFAULT 'PENDING',
    "source_type" "InvoiceScanSourceType" NOT NULL DEFAULT 'INVOICE',
    "provider" TEXT,
    "model" TEXT,
    "raw_extraction" JSONB,
    "normalized_draft" JSONB,
    "confidence" DOUBLE PRECISION,
    "error" TEXT,
    "dedupe_key" TEXT NOT NULL,
    "applied_document_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "invoice_scans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "invoice_scans_tenant_id_dedupe_key_key" ON "invoice_scans"("tenant_id", "dedupe_key");

-- CreateIndex
CREATE INDEX "invoice_scans_tenant_id_status_created_at_idx" ON "invoice_scans"("tenant_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "invoice_scans_tenant_id_file_id_idx" ON "invoice_scans"("tenant_id", "file_id");

-- AddForeignKey
ALTER TABLE "invoice_scans" ADD CONSTRAINT "invoice_scans_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_scans" ADD CONSTRAINT "invoice_scans_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_scans" ADD CONSTRAINT "invoice_scans_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_scans" ADD CONSTRAINT "invoice_scans_applied_document_id_fkey" FOREIGN KEY ("applied_document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
