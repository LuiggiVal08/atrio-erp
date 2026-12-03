ALTER TABLE "document_lines"
  ADD COLUMN "purchase_conversion_factor" DOUBLE PRECISION,
  ADD COLUMN "purchase_price_source" VARCHAR(16),
  ADD COLUMN "purchase_price_revision_id" UUID;

CREATE INDEX "document_lines_purchase_price_revision_id_idx"
  ON "document_lines"("purchase_price_revision_id");

ALTER TABLE "document_lines"
  ADD CONSTRAINT "document_lines_purchase_price_revision_id_fkey"
  FOREIGN KEY ("purchase_price_revision_id") REFERENCES "price_revisions"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "purchase_invoices"
  ADD COLUMN "supplier_accepted_currency" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "supplier_currency_accepted_at" TIMESTAMP(3),
  ADD COLUMN "supplier_currency_accepted_by_user_id" UUID;
