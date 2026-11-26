-- CreateTable
CREATE TABLE "currencies" (
    "code" VARCHAR(10) NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "digits" INTEGER NOT NULL DEFAULT 2,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "currencies_pkey" PRIMARY KEY ("code")
);


INSERT INTO currencies (code, name, symbol, digits, active) VALUES
('ARS', 'Peso argentino', 'AR$', 2, true),
('AUD', 'Dólar australiano', 'A$', 2, true),
('BOB', 'Boliviano', 'Bs', 2, true),
('BRL', 'Real', 'R$', 2, true),
('CAD', 'Dólar canadiense', 'C$', 2, true),
('CHF', 'Franco suizo', 'CHF', 2, true),
('CLP', 'Peso chileno', 'CLP$', 0, true),
('CNY', 'Yuan', '¥', 2, true),
('COP', 'Peso colombiano', 'COL$', 2, true),
('CRC', 'Colón costarricense', '₡', 2, true),
('DKK', 'Corona danesa', 'kr', 2, true),
('DOP', 'Peso dominicano', 'RD$', 2, true),
('EUR', 'Euro', '€', 2, true),
('GBP', 'Libra esterlina', '£', 2, true),
('GTQ', 'Quetzal', 'Q', 2, true),
('HNL', 'Lempira', 'L', 2, true),
('INR', 'Rupia india', '₹', 2, true),
('JPY', 'Yen', '¥', 0, true),
('KRW', 'Won', '₩', 0, true),
('MXN', 'Peso mexicano', 'MX$', 2, true),
('NIO', 'Córdoba', 'C$', 2, true),
('NOK', 'Corona noruega', 'kr', 2, true),
('NZD', 'Dólar neozelandés', 'NZ$', 2, true),
('PAB', 'Balboa', 'B/.', 2, true),
('PEN', 'Sol', 'S/', 2, true),
('PLN', 'Złoty', 'zł', 2, true),
('PYG', 'Guaraní', '₲', 0, true),
('SEK', 'Corona sueca', 'kr', 2, true),
('SVC', 'Colón salvadoreño', 'US$', 2, true),
('TRY', 'Lira turca', '₺', 2, true),
('USDT', 'Tether', '₮', 6, true),
('USD', 'Dólar', 'US$', 2, true),
('UYU', 'Peso uruguayo', '$U', 2, true),
('VES', 'Bolívar', 'Bs.', 2, true),
('ZAR', 'Rand', 'R', 2, true)
ON CONFLICT (code) DO NOTHING;
