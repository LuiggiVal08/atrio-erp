import { describe, expect, it } from 'vitest';

import {
  getActiveCurrencyOptions,
  getCurrencyDigits,
  getCurrencyLabel,
  getCurrencyLocale,
  getCurrencyOptions,
  getCurrencySymbol,
  isKnownCurrency,
  LEGACY_VES_CODES,
  normalizeCurrency,
  SUPPORTED_CURRENCY_CODES,
} from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';

describe('normalizeCurrency', () => {
  it('maps the legacy VED code to VES', () => {
    expect(normalizeCurrency('VED')).toBe('VES');
    expect(normalizeCurrency('ved')).toBe('VES');
  });

  it('uses VES when no currency is provided', () => {
    expect(normalizeCurrency()).toBe('VES');
    expect(normalizeCurrency(null)).toBe('VES');
  });

  it('uppercases other ISO codes', () => {
    expect(normalizeCurrency('usd')).toBe('USD');
    expect(normalizeCurrency(' eur ')).toBe('EUR');
  });

  it('exposes legacy codes for existing rate lookups', () => {
    expect(LEGACY_VES_CODES).toEqual(['VES', 'VED']);
  });
});

describe('currency catalog', () => {
  it('exposes display symbols instead of ISO codes', () => {
    expect(getCurrencySymbol('VES')).toBe('Bs.');
    expect(getCurrencySymbol('USD')).toBe('US$');
    expect(getCurrencySymbol('EUR')).toBe('€');
    expect(getCurrencySymbol('MXN')).toBe('MX$');
    expect(getCurrencySymbol('ARS')).toBe('AR$');
    expect(getCurrencySymbol('CLP')).toBe('CLP$');
  });

  it('keeps unknown ISO codes usable without a hardcoded list', () => {
    expect(isKnownCurrency('XYZ')).toBe(false);
    expect(getCurrencySymbol('xyz')).toBe('XYZ');
    expect(getCurrencyDigits('XYZ')).toBe(2);
    expect(getCurrencyLocale('XYZ')).toBe('en-US');
  });

  it('covers the countries supported by the platform', () => {
    expect(SUPPORTED_CURRENCY_CODES.length).toBeGreaterThanOrEqual(30);
    for (const code of ['VES', 'ARS', 'MXN', 'CLP', 'COP', 'BRL', 'PYG', 'UYU', 'PEN']) {
      expect(isKnownCurrency(code)).toBe(true);
    }
  });

  it('builds dropdown labels with ISO code, localized name and symbol', () => {
    expect(getCurrencyLabel('VES')).toBe('VES · Bolívar (Bs.)');
    expect(getCurrencyLabel('USD', 'en')).toBe('USD · US Dollar (US$)');
    expect(getCurrencyLabel('COP')).toBe('COP · Peso colombiano (COL$)');
    expect(getCurrencyLabel('XYZ')).toBe('XYZ');
    const options = getCurrencyOptions();
    expect(options.find((option) => option.value === 'MXN')).toEqual({
      value: 'MXN',
      label: 'MXN · Peso mexicano (MX$)',
    });
  });

  it('respects zero-decimal currencies', () => {
    expect(getCurrencyDigits('CLP')).toBe(0);
    expect(getCurrencyDigits('JPY')).toBe(0);
  });

  it('keeps two decimal digits for COP prices', () => {
    expect(getCurrencyDigits('COP')).toBe(2);
    expect(formatMoney(8.5, 'COP')).toBe('COL$ 8,50');
    expect(formatMoney(5.1, 'COP')).toBe('COL$ 5,10');
  });
});

describe('getActiveCurrencyOptions', () => {
  it('keeps the base currency and enabled currencies only', () => {
    const options = getActiveCurrencyOptions([
      { currency: 'VES', isBase: true, isEnabled: true },
      { currency: 'USD', isBase: false, isEnabled: true },
      { currency: 'COP', isBase: false, isEnabled: false },
    ]);

    expect(options.map((option) => option.value)).toEqual(['VES', 'USD']);
    expect(options[0].label).toBe('VES · Bolívar (Bs.)');
  });
});

describe('formatMoney', () => {
  it('uses the currency symbol and the currency locale by default', () => {
    expect(formatMoney(1234.5, 'VES')).toBe('Bs. 1.234,50');
    expect(formatMoney(1234.5, 'USD')).toBe('US$ 1,234.50');
    expect(formatMoney(1234, 'CLP')).toBe('CLP$ 1.234');
  });

  it('normalizes legacy codes before formatting', () => {
    expect(formatMoney(10, 'VED')).toBe('Bs. 10,00');
  });

  it('keeps the previous behavior when no currency is provided', () => {
    expect(formatMoney(10)).toBe('10.00');
  });

  it('honors explicit fraction digits and locale overrides', () => {
    expect(formatMoney(10, 'VES', 0, 'en-US')).toBe('Bs. 10');
  });
});
