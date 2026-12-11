import { describe, expect, it } from 'vitest';

import type { PricingCurrency } from '@/modules/localization/hooks/useCurrencyConfig';
import type { CurrencyRate } from '@/modules/localization/hooks/useCurrencyRates';
import {
  resolveCatalogRate,
  toProductHit,
  type ProductHit,
} from '@/modules/pos/hooks/usePosSearch';

const pricing: PricingCurrency = { baseCurrency: 'VES', currency: 'USD', source: 'tenant' };

const rate = (fromCurrency: string, toCurrency: string, value: number): CurrencyRate => ({
  id: 'rate-1',
  fromCurrency,
  toCurrency,
  rate: value,
  date: '2026-11-24',
  source: 'manual',
  provider: null,
});

describe('POS catalog pricing', () => {
  it('resolves the reference-to-base rate from a registered rate', () => {
    expect(resolveCatalogRate([rate('USD', 'VES', 40)], 'USD', 'VES')).toBe(40);
  });

  it('resolves the reference-to-base rate from an inverse registered rate', () => {
    expect(resolveCatalogRate([rate('VES', 'USD', 40)], 'USD', 'VES')).toBe(1 / 40);
  });

  it('keeps catalog prices in the reference currency and computes the base equivalent', () => {
    const hit = toProductHit(
      { id: 'p1', name: 'Producto', unitPrice: 2.5, taxRate: 16 },
      pricing,
      40,
    ) as ProductHit;

    expect(hit.price).toBe(2.5);
    expect(hit.basePrice).toBe(100);
    expect(hit.currency).toBe('USD');
    expect(hit.catalogRate).toBe(40);
  });

  it('falls back to the base currency while pricing is loading', () => {
    const hit = toProductHit(
      { id: 'p2', name: 'Producto', unitPrice: 100 },
      undefined,
    ) as ProductHit;

    expect(hit.currency).toBe('VES');
    expect(hit.basePrice).toBeUndefined();
  });

  it('keeps base prices when the pricing currency is the base currency', () => {
    const hit = toProductHit(
      { id: 'p2', name: 'Producto', unitPrice: 100 },
      { baseCurrency: 'VES', currency: 'VES', source: 'base' },
      1,
    ) as ProductHit;

    expect(hit.price).toBe(100);
    expect(hit.basePrice).toBeUndefined();
    expect(hit.currency).toBe('VES');
  });
});
