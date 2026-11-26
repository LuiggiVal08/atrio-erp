ALTER TABLE "product_categories"
  ADD COLUMN IF NOT EXISTS "image_file_id" UUID;

CREATE UNIQUE INDEX IF NOT EXISTS "product_categories_tenant_id_image_file_id_key"
  ON "product_categories"("tenant_id", "image_file_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'product_categories_tenant_id_image_file_id_fkey'
  ) THEN
    ALTER TABLE "product_categories"
      ADD CONSTRAINT "product_categories_tenant_id_image_file_id_fkey"
      FOREIGN KEY ("tenant_id", "image_file_id")
      REFERENCES "files"("tenant_id", "id")
      ON DELETE RESTRICT
      ON UPDATE CASCADE;
  END IF;
END $$;
