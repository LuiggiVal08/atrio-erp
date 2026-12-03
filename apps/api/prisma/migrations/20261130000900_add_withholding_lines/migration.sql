-- AlterTable
ALTER TABLE "payment_lines" ADD COLUMN     "withholding_amount" DOUBLE PRECISION,
ADD COLUMN     "withholding_base_amount" DOUBLE PRECISION,
ADD COLUMN     "withholding_tax_type" TEXT;

-- CreateTable
CREATE TABLE "withholding_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "tax_type" TEXT NOT NULL,
    "tax_rate" DECIMAL(5,2) NOT NULL,
    "base_amount" DECIMAL(15,2) NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'VES',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "withholding_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "withholding_lines_tenant_id_document_id_idx" ON "withholding_lines"("tenant_id", "document_id");

-- AddForeignKey
ALTER TABLE "withholding_lines" ADD CONSTRAINT "withholding_lines_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withholding_lines" ADD CONSTRAINT "withholding_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

