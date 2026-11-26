import {
  formatCurrencyAmount,
  getCurrencySymbol,
  isKnownCurrency,
  LEGACY_VES_CODES,
  normalizeCurrency,
  SUPPORTED_CURRENCY_CODES,
} from '../../../src/common/utils/currency';

describe('normalizeCurrency', () => {
  it('maps the legacy VED code to VES', () => {
    expect(normalizeCurrency('VED')).toBe('VES');
    expect(normalizeCurrency('ved')).toBe('VES');
  });

  it('uses VES when no currency is provided', () => {
    expect(normalizeCurrency()).toBe('VES');
    expect(normalizeCurrency('')).toBe('VES');
  });

  it('uppercases other ISO codes', () => {
    expect(normalizeCurrency('usd')).toBe('USD');
    expect(normalizeCurrency(' EUR ')).toBe('EUR');
  });

  it('exposes legacy codes for existing rate lookups', () => {
    expect(LEGACY_VES_CODES).toEqual(['VES', 'VED']);
  });
});

describe('currency catalog', () => {
  it('uses display symbols for known currencies', () => {
    expect(getCurrencySymbol('VES')).toBe('Bs.');
    expect(getCurrencySymbol('USD')).toBe('US$');
    expect(getCurrencySymbol('MXN')).toBe('MX$');
    expect(getCurrencySymbol('ARS')).toBe('AR$');
  });

  it('supports additional countries without a hardcoded list', () => {
    expect(SUPPORTED_CURRENCY_CODES.length).toBeGreaterThanOrEqual(30);
    for (const code of ['MXN', 'ARS', 'CLP', 'COP', 'BRL', 'PYG']) {
      expect(isKnownCurrency(code)).toBe(true);
    }
    expect(isKnownCurrency('XYZ')).toBe(false);
    expect(getCurrencySymbol('XYZ')).toBe('XYZ');
  });

  it('formats amounts with the symbol', () => {
    expect(formatCurrencyAmount(1234.5, 'VES')).toBe('Bs. 1.234,50');
    expect(formatCurrencyAmount(1234.5, 'USD')).toBe('US$ 1,234.50');
    expect(formatCurrencyAmount(1234, 'CLP')).toBe('CLP$ 1.234');
  });
});
