-- CreateEnum
CREATE TYPE "ProductUnitOfMeasure" AS ENUM ('UND', 'KG', 'LT', 'MT', 'SERV');

-- CreateEnum
CREATE TYPE "ProductValuationMethod" AS ENUM ('WEIGHTED_AVERAGE');

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "cost_currency" CHAR(3) NOT NULL DEFAULT 'USD',
ADD COLUMN     "unit_of_measure" "ProductUnitOfMeasure" NOT NULL DEFAULT 'UND',
ADD COLUMN     "valuation_method" "ProductValuationMethod" NOT NULL DEFAULT 'WEIGHTED_AVERAGE';

-- AlterTable
ALTER TABLE "product_cost_history" ADD COLUMN     "average_cost" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "last_cost" DOUBLE PRECISION NOT NULL DEFAULT 0;

