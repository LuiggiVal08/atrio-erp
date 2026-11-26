-- CreateEnum
CREATE TYPE "ProductInputBehavior" AS ENUM ('SOLO_CONSUMO', 'SOLO_VENTA', 'AMBOS');

-- CreateEnum
CREATE TYPE "StockMovementReason" AS ENUM ('PURCHASE_IN', 'PRODUCTION_OUTPUT', 'PRODUCTION_CONSUMPTION', 'SHRINKAGE', 'SALE_RESALE', 'SALE_ELABORATED', 'SALE_INPUT', 'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT');

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "input_behavior" "ProductInputBehavior",
ADD COLUMN     "is_sellable" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "reason" "StockMovementReason";

