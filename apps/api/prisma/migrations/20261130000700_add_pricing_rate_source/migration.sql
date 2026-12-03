-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "pricing_rate_source" TEXT;

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "pricing_rate_source" TEXT;

-- AlterTable
ALTER TABLE "stock_transfers" ADD COLUMN     "exchange_rate_snapshot" DECIMAL(15,6);

