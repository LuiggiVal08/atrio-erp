import { describe, expect, it } from 'vitest';

import en from '@/i18n/en.json';
import es from '@/i18n/es.json';
import { pricingCurrencyHintKey } from '@/modules/localization/hooks/useCurrencyConfig';

describe('pricingCurrencyHintKey', () => {
  it('uses the single-currency hint when the display currency is inherited from the base', () => {
    expect(pricingCurrencyHintKey('base')).toBe('settings.currencies.singleCurrencyHint');
  });

  it('uses the reference hint when the display currency comes from tenant or branch settings', () => {
    expect(pricingCurrencyHintKey('tenant')).toBe('settings.currencies.referenceCurrencyHint');
    expect(pricingCurrencyHintKey('branch')).toBe('settings.currencies.referenceCurrencyHint');
  });

  it('describes reference prices and invoices in the base currency', () => {
    const spanish = (es as any).settings.currencies;
    const english = (en as any).settings.currencies;

    expect(spanish.referenceCurrency).toBe('Precio de referencia');
    expect(spanish.referenceCurrencyHint).toContain('facturas siempre usan');
    expect(english.referenceCurrency).toBe('Reference price');
    expect(english.referenceCurrencyHint).toContain('invoices always use');
  });
});
