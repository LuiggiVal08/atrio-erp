export interface CurrencyMetadata {
  code: string;
  symbol: string;
  name: string;
  nameEn: string;
  locale: string;
  digits: number;
}

export const CURRENCIES: readonly CurrencyMetadata[] = [
  {
    code: 'ARS',
    symbol: 'AR$',
    name: 'Peso argentino',
    nameEn: 'Argentine Peso',
    locale: 'es-AR',
    digits: 2,
  },
  {
    code: 'AUD',
    symbol: 'A$',
    name: 'Dólar australiano',
    nameEn: 'Australian Dollar',
    locale: 'en-AU',
    digits: 2,
  },
  {
    code: 'BOB',
    symbol: 'Bs',
    name: 'Boliviano',
    nameEn: 'Bolivian Boliviano',
    locale: 'es-BO',
    digits: 2,
  },
  { code: 'BRL', symbol: 'R$', name: 'Real', nameEn: 'Brazilian Real', locale: 'pt-BR', digits: 2 },
  {
    code: 'CAD',
    symbol: 'C$',
    name: 'Dólar canadiense',
    nameEn: 'Canadian Dollar',
    locale: 'en-CA',
    digits: 2,
  },
  {
    code: 'CHF',
    symbol: 'CHF',
    name: 'Franco suizo',
    nameEn: 'Swiss Franc',
    locale: 'de-CH',
    digits: 2,
  },
  {
    code: 'CLP',
    symbol: 'CLP$',
    name: 'Peso chileno',
    nameEn: 'Chilean Peso',
    locale: 'es-CL',
    digits: 0,
  },
  { code: 'CNY', symbol: '¥', name: 'Yuan', nameEn: 'Chinese Yuan', locale: 'zh-CN', digits: 2 },
  {
    code: 'COP',
    symbol: 'COL$',
    name: 'Peso colombiano',
    nameEn: 'Colombian Peso',
    locale: 'es-CO',
    digits: 2,
  },
  {
    code: 'CRC',
    symbol: '₡',
    name: 'Colón costarricense',
    nameEn: 'Costa Rican Colón',
    locale: 'es-CR',
    digits: 2,
  },
  {
    code: 'DKK',
    symbol: 'kr',
    name: 'Corona danesa',
    nameEn: 'Danish Krone',
    locale: 'da-DK',
    digits: 2,
  },
  {
    code: 'DOP',
    symbol: 'RD$',
    name: 'Peso dominicano',
    nameEn: 'Dominican Peso',
    locale: 'es-DO',
    digits: 2,
  },
  { code: 'EUR', symbol: '€', name: 'Euro', nameEn: 'Euro', locale: 'es-ES', digits: 2 },
  {
    code: 'GBP',
    symbol: '£',
    name: 'Libra esterlina',
    nameEn: 'British Pound',
    locale: 'en-GB',
    digits: 2,
  },
  {
    code: 'GTQ',
    symbol: 'Q',
    name: 'Quetzal',
    nameEn: 'Guatemalan Quetzal',
    locale: 'es-GT',
    digits: 2,
  },
  {
    code: 'HNL',
    symbol: 'L',
    name: 'Lempira',
    nameEn: 'Honduran Lempira',
    locale: 'es-HN',
    digits: 2,
  },
  {
    code: 'INR',
    symbol: '₹',
    name: 'Rupia india',
    nameEn: 'Indian Rupee',
    locale: 'en-IN',
    digits: 2,
  },
  { code: 'JPY', symbol: '¥', name: 'Yen', nameEn: 'Japanese Yen', locale: 'ja-JP', digits: 0 },
  { code: 'KRW', symbol: '₩', name: 'Won', nameEn: 'South Korean Won', locale: 'ko-KR', digits: 0 },
  {
    code: 'MXN',
    symbol: 'MX$',
    name: 'Peso mexicano',
    nameEn: 'Mexican Peso',
    locale: 'es-MX',
    digits: 2,
  },
  {
    code: 'NIO',
    symbol: 'C$',
    name: 'Córdoba',
    nameEn: 'Nicaraguan Córdoba',
    locale: 'es-NI',
    digits: 2,
  },
  {
    code: 'NOK',
    symbol: 'kr',
    name: 'Corona noruega',
    nameEn: 'Norwegian Krone',
    locale: 'nb-NO',
    digits: 2,
  },
  {
    code: 'NZD',
    symbol: 'NZ$',
    name: 'Dólar neozelandés',
    nameEn: 'New Zealand Dollar',
    locale: 'en-NZ',
    digits: 2,
  },
  {
    code: 'PAB',
    symbol: 'B/.',
    name: 'Balboa',
    nameEn: 'Panamanian Balboa',
    locale: 'es-PA',
    digits: 2,
  },
  { code: 'PEN', symbol: 'S/', name: 'Sol', nameEn: 'Peruvian Sol', locale: 'es-PE', digits: 2 },
  { code: 'PLN', symbol: 'zł', name: 'Złoty', nameEn: 'Polish Złoty', locale: 'pl-PL', digits: 2 },
  {
    code: 'PYG',
    symbol: '₲',
    name: 'Guaraní',
    nameEn: 'Paraguayan Guaraní',
    locale: 'es-PY',
    digits: 0,
  },
  {
    code: 'SEK',
    symbol: 'kr',
    name: 'Corona sueca',
    nameEn: 'Swedish Krona',
    locale: 'sv-SE',
    digits: 2,
  },
  {
    code: 'SVC',
    symbol: 'US$',
    name: 'Colón salvadoreño',
    nameEn: 'Salvadoran Colón',
    locale: 'es-SV',
    digits: 2,
  },
  {
    code: 'TRY',
    symbol: '₺',
    name: 'Lira turca',
    nameEn: 'Turkish Lira',
    locale: 'tr-TR',
    digits: 2,
  },
  { code: 'USDT', symbol: '₮', name: 'Tether', nameEn: 'Tether USD', locale: 'en-US', digits: 6 },
  { code: 'USD', symbol: 'US$', name: 'Dólar', nameEn: 'US Dollar', locale: 'en-US', digits: 2 },
  {
    code: 'UYU',
    symbol: '$U',
    name: 'Peso uruguayo',
    nameEn: 'Uruguayan Peso',
    locale: 'es-UY',
    digits: 2,
  },
  {
    code: 'VES',
    symbol: 'Bs.',
    name: 'Bolívar',
    nameEn: 'Venezuelan Bolívar',
    locale: 'es-VE',
    digits: 2,
  },
  {
    code: 'ZAR',
    symbol: 'R',
    name: 'Rand',
    nameEn: 'South African Rand',
    locale: 'en-ZA',
    digits: 2,
  },
];

export const LEGACY_VES_CODES = ['VES', 'VED'] as const;

const CURRENCY_BY_CODE = new Map(CURRENCIES.map((currency) => [currency.code, currency]));

export const SUPPORTED_CURRENCY_CODES: readonly string[] = CURRENCIES.map(
  (currency) => currency.code,
);

export function normalizeCurrency(currency?: string | null, fallback = 'VES'): string {
  const normalized = currency?.trim().toUpperCase();
  if (!normalized) return fallback;
  return normalized === 'VED' ? 'VES' : normalized;
}

export function getCurrencyMetadata(code?: string | null): CurrencyMetadata | undefined {
  return CURRENCY_BY_CODE.get(normalizeCurrency(code, ''));
}

export function isKnownCurrency(code?: string | null): boolean {
  return getCurrencyMetadata(code) !== undefined;
}

export function getCurrencySymbol(code?: string | null): string {
  return getCurrencyMetadata(code)?.symbol ?? normalizeCurrency(code, '');
}

export function getCurrencyDigits(code?: string | null): number {
  return getCurrencyMetadata(code)?.digits ?? 2;
}

export function getCurrencyLocale(code?: string | null, fallback = 'en-US'): string {
  return getCurrencyMetadata(code)?.locale ?? fallback;
}

export function getCurrencyName(code?: string | null, locale: string = 'es'): string {
  const metadata = getCurrencyMetadata(code);
  if (!metadata) return normalizeCurrency(code, '');
  return locale.startsWith('en') ? metadata.nameEn : metadata.name;
}

export function getCurrencyLabel(code?: string | null, locale: string = 'es'): string {
  const currency = normalizeCurrency(code, '');
  if (!currency) return '';
  const metadata = getCurrencyMetadata(currency);
  if (!metadata) return currency;
  return `${currency} · ${getCurrencyName(currency, locale)} (${metadata.symbol})`;
}

export interface CurrencyAvailability {
  currency: string;
  isBase: boolean;
  isEnabled: boolean;
}

export function getActiveCurrencyOptions(
  currencies: readonly CurrencyAvailability[],
  locale: string = 'es',
): Array<{ value: string; label: string }> {
  return currencies
    .filter((currency) => currency.isBase || currency.isEnabled)
    .map((currency) => ({
      value: currency.currency,
      label: getCurrencyLabel(currency.currency, locale),
    }));
}

export function getCurrencyOptions(locale: string = 'es'): Array<{ value: string; label: string }> {
  return CURRENCIES.map((currency) => ({
    value: currency.code,
    label: getCurrencyLabel(currency.code, locale),
  }));
}
