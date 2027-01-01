-- AlterTable
ALTER TABLE "stock_lots" ADD COLUMN IF NOT EXISTS "fefo_enabled" BOOLEAN NOT NULL DEFAULT true;
