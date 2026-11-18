DELETE FROM "product_suppliers" ps
WHERE NOT EXISTS (
    SELECT 1
    FROM "partners" p
    WHERE p."id" = ps."partner_id"
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'product_suppliers_partner_id_fkey'
          AND conrelid = 'product_suppliers'::regclass
    ) THEN
        ALTER TABLE "product_suppliers"
            ADD CONSTRAINT "product_suppliers_partner_id_fkey"
            FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END
$$;
