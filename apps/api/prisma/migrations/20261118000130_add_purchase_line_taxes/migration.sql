ALTER TABLE "document_lines"
  ADD COLUMN IF NOT EXISTS "unit_of_measure" TEXT,
  ADD COLUMN IF NOT EXISTS "note" TEXT;

CREATE TABLE IF NOT EXISTS "purchase_order_line_taxes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "line_id" UUID NOT NULL,
  "tax_type" TEXT NOT NULL,
  "base_imponible" DECIMAL(18, 2) NOT NULL,
  "percentage" DECIMAL(7, 4) NOT NULL,
  "amount" DECIMAL(18, 2) NOT NULL,
  "is_withholding" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "purchase_order_line_taxes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "purchase_order_line_taxes_tenant_line_idx"
  ON "purchase_order_line_taxes"("tenant_id", "line_id");

ALTER TABLE "purchase_order_line_taxes"
  ADD CONSTRAINT "purchase_order_line_taxes_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "purchase_order_line_taxes"
  ADD CONSTRAINT "purchase_order_line_taxes_line_id_fkey"
  FOREIGN KEY ("line_id") REFERENCES "document_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;
