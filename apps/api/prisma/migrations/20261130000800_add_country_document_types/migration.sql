-- CreateTable
CREATE TABLE "country_document_types" (
    "country" CHAR(2) NOT NULL,
    "type" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "validation_regex" TEXT NOT NULL,
    "example" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "country_document_types_pkey" PRIMARY KEY ("country","type")
);


INSERT INTO country_document_types (country, type, label, validation_regex, example, is_active) VALUES
('VE', 'CI', 'Cédula de identidad', '^V\d{7,8}$', 'V12345678', true),
('VE', 'RIF', 'RIF', '^[VEJGP]\d{9}$', 'J123456789', true),
('VE', 'PASS', 'Pasaporte', '^[A-Z0-9]{6,12}$', 'A1234567', true),
('CO', 'CC', 'Cédula de ciudadanía', '^\d{6,10}$', '123456789', true),
('CO', 'CE', 'Cédula de extranjería', '^\d{6,10}$', '1234567', true),
('CO', 'NIT', 'NIT', '^\d{9,10}$', '900123456', true),
('CO', 'TI', 'Tarjeta de identidad', '^\d{6,10}$', '1234567890', true),
('CO', 'PASS', 'Pasaporte', '^[A-Z0-9]{6,12}$', 'A1234567', true)
ON CONFLICT (country, type) DO NOTHING;
