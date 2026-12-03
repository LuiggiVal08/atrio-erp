ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'purchase_invoice';

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'PURCHASE_INVOICE_MATCH';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'PURCHASE_INVOICE_PAYMENT';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'PURCHASE_INVOICE_CLOSE';

ALTER TABLE "purchase_orders"
  ADD COLUMN IF NOT EXISTS "invoiced_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "closed_at" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "purchase_invoices" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "document_id" UUID NOT NULL,
  "purchase_order_id" UUID NOT NULL,
  "vendor_id" UUID NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "invoice_number" TEXT NOT NULL,
  "control_number" TEXT,
  "issue_date" DATE NOT NULL,
  "due_date" DATE,
  "currency" CHAR(3) NOT NULL,
  "exchange_rate" DECIMAL(15, 6) NOT NULL DEFAULT 1,
  "base_currency" CHAR(3) NOT NULL DEFAULT 'VES',
  "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "tax_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "discount_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "withholding_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "credit_fiscal_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "total" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "paid_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "credited_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "supplier_tax_id_value" TEXT,
  "supplier_tax_id_country" CHAR(2),
  "supplier_tax_id_type" TEXT,
  "supplier_fiscal_condition" TEXT,
  "payment_terms" TEXT,
  "match_status" TEXT,
  "match_details" JSONB,
  "notes" TEXT,
  "approved_at" TIMESTAMP(3),
  "paid_at" TIMESTAMP(3),
  "closed_at" TIMESTAMP(3),
  "created_by_id" UUID,
  "updated_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMP(3),

  CONSTRAINT "purchase_invoices_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "purchase_invoices_document_id_key"
  ON "purchase_invoices"("document_id");
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_invoices_tenant_id_vendor_id_invoice_number_key"
  ON "purchase_invoices"("tenant_id", "vendor_id", "invoice_number");
CREATE INDEX IF NOT EXISTS "purchase_invoices_tenant_id_status_idx"
  ON "purchase_invoices"("tenant_id", "status");
CREATE INDEX IF NOT EXISTS "purchase_invoices_tenant_id_purchase_order_id_idx"
  ON "purchase_invoices"("tenant_id", "purchase_order_id");
CREATE INDEX IF NOT EXISTS "purchase_invoices_tenant_id_created_at_idx"
  ON "purchase_invoices"("tenant_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "purchase_invoice_lines" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "invoice_id" UUID NOT NULL,
  "document_line_id" UUID NOT NULL,
  "purchase_order_line_id" UUID,
  "line_number" INTEGER NOT NULL,
  "description" TEXT NOT NULL,
  "quantity" DOUBLE PRECISION NOT NULL,
  "unit_price" DOUBLE PRECISION NOT NULL,
  "tax_rate" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "discount_rate" DOUBLE PRECISION,
  "discount_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "line_total" DOUBLE PRECISION NOT NULL,
  "matched_quantity" DOUBLE PRECISION,
  "product_id" UUID,
  "warehouse_id" UUID,
  "unit_of_measure" TEXT,
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "purchase_invoice_lines_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "purchase_invoice_lines_invoice_id_line_number_key"
  ON "purchase_invoice_lines"("invoice_id", "line_number");
CREATE INDEX IF NOT EXISTS "purchase_invoice_lines_tenant_id_invoice_id_idx"
  ON "purchase_invoice_lines"("tenant_id", "invoice_id");
CREATE INDEX IF NOT EXISTS "purchase_invoice_lines_tenant_id_purchase_order_line_id_idx"
  ON "purchase_invoice_lines"("tenant_id", "purchase_order_line_id");

CREATE TABLE IF NOT EXISTS "purchase_invoice_line_taxes" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "line_id" UUID NOT NULL,
  "tax_type" TEXT NOT NULL,
  "base_imponible" DOUBLE PRECISION NOT NULL,
  "percentage" DOUBLE PRECISION NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "is_withholding" BOOLEAN NOT NULL DEFAULT false,
  "is_credit_fiscal" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "purchase_invoice_line_taxes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "purchase_invoice_line_taxes_tenant_id_line_id_idx"
  ON "purchase_invoice_line_taxes"("tenant_id", "line_id");

ALTER TABLE "purchase_invoices"
  ADD CONSTRAINT "purchase_invoices_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoices"
  ADD CONSTRAINT "purchase_invoices_document_id_fkey"
  FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoices"
  ADD CONSTRAINT "purchase_invoices_purchase_order_id_fkey"
  FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoices"
  ADD CONSTRAINT "purchase_invoices_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "purchase_invoices"
  ADD CONSTRAINT "purchase_invoices_updated_by_id_fkey"
  FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "purchase_invoice_lines"
  ADD CONSTRAINT "purchase_invoice_lines_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice_lines"
  ADD CONSTRAINT "purchase_invoice_lines_invoice_id_fkey"
  FOREIGN KEY ("invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice_lines"
  ADD CONSTRAINT "purchase_invoice_lines_document_line_id_fkey"
  FOREIGN KEY ("document_line_id") REFERENCES "document_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice_lines"
  ADD CONSTRAINT "purchase_invoice_lines_purchase_order_line_id_fkey"
  FOREIGN KEY ("purchase_order_line_id") REFERENCES "document_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "purchase_invoice_line_taxes"
  ADD CONSTRAINT "purchase_invoice_line_taxes_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_invoice_line_taxes"
  ADD CONSTRAINT "purchase_invoice_line_taxes_line_id_fkey"
  FOREIGN KEY ("line_id") REFERENCES "purchase_invoice_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;
