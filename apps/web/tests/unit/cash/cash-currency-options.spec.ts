import { describe, expect, it } from 'vitest';
import { buildCashCurrencyOptions } from '@/modules/cash/hooks/useCashCurrencyOptions';
import type { TenantCurrency } from '@/modules/localization/hooks/useCurrencyConfig';

describe('buildCashCurrencyOptions', () => {
  it('starts with the tenant base currency and adds enabled and denomination currencies', () => {
    const currencies: TenantCurrency[] = [
      { id: '1', tenantId: 't', currency: 'USD', isBase: false, isEnabled: true, displayOrder: 1 },
      { id: '2', tenantId: 't', currency: 'COP', isBase: true, isEnabled: true, displayOrder: 0 },
    ];
    const denominations = [
      { id: '1', tenantId: 't', currency: 'COP', denomValue: 20000, isActive: true },
      { id: '2', tenantId: 't', currency: 'COP', denomValue: 10000, isActive: true },
      { id: '3', tenantId: 't', currency: 'USD', denomValue: 100, isActive: true },
    ];

    const result = buildCashCurrencyOptions('COP', currencies, denominations);

    expect(result.currencies).toEqual(['COP', 'USD']);
    expect(result.denominationOptions).toEqual({
      COP: [20000, 10000],
      USD: [100],
    });
  });

  it('keeps the base currency even when no denominations exist', () => {
    const result = buildCashCurrencyOptions('COP', [], []);

    expect(result.currencies).toEqual(['COP']);
    expect(result.denominationOptions).toEqual({ COP: [] });
  });
});
