-- AlterTable
ALTER TABLE "document_lines" ADD COLUMN     "batch_id" UUID,
ADD COLUMN     "expiration_date" TIMESTAMP(3),
ADD COLUMN     "fefo_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "serial_number" TEXT,
ADD COLUMN     "variant_id" UUID;

-- AlterTable
ALTER TABLE "stock" ADD COLUMN     "batch_id" UUID,
ADD COLUMN     "expiration_date" TIMESTAMP(3),
ADD COLUMN     "fefo_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "serial_number" TEXT,
ADD COLUMN     "variant_id" UUID;

