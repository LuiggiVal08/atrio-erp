ALTER TABLE "document_lines"
  ADD COLUMN IF NOT EXISTS "is_included_in_price" BOOLEAN NOT NULL DEFAULT false;
