-- AlterTable
ALTER TABLE "sales_invoices" ADD COLUMN     "advance_applied_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "credit_due_date" TIMESTAMP(3),
ADD COLUMN     "receivable_total" DOUBLE PRECISION NOT NULL DEFAULT 0;

