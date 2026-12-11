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

  it('omits disabled, inactive, and unhandled currencies', () => {
    const currencies: TenantCurrency[] = [
      { id: '1', tenantId: 't', currency: 'USD', isBase: false, isEnabled: false, displayOrder: 1 },
      { id: '2', tenantId: 't', currency: 'EUR', isBase: false, isEnabled: false, displayOrder: 2 },
      { id: '3', tenantId: 't', currency: 'CLP', isBase: false, isEnabled: true, displayOrder: 3 },
    ];
    const denominations = [
      { id: '1', tenantId: 't', currency: 'USD', denomValue: 1, isActive: true },
      { id: '2', tenantId: 't', currency: 'EUR', denomValue: 1, isActive: true },
      { id: '3', tenantId: 't', currency: 'JPY', denomValue: 1000, isActive: true },
      { id: '4', tenantId: 't', currency: 'CLP', denomValue: 100, isActive: false },
      { id: '5', tenantId: 't', currency: 'CLP', denomValue: 500, isActive: true },
    ];

    const result = buildCashCurrencyOptions('COP', currencies, denominations);

    expect(result.currencies).toEqual(['COP', 'CLP']);
    expect(result.denominationOptions).toEqual({ COP: [], CLP: [500] });
  });
});
