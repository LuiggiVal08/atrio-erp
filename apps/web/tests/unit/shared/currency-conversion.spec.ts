import { describe, expect, it } from 'vitest';

import {
  findLatestRate,
  resolveConversionRate,
  resolveConversionRateDetails,
} from '@/shared/lib/currency-conversion';

const rates = [
  { fromCurrency: 'USD', toCurrency: 'VES', rate: 900, date: '2026-12-01' },
  { fromCurrency: 'USD', toCurrency: 'VES', rate: 936.96, date: '2026-12-09' },
  { fromCurrency: 'USD', toCurrency: 'COP', rate: 4100, date: '2026-12-08' },
  { fromCurrency: 'EUR', toCurrency: 'VES', rate: 1000, date: '2026-12-07' },
];

describe('currency conversion', () => {
  it('returns the latest positive direct rate', () => {
    expect(findLatestRate(rates, 'USD', 'VES')?.rate).toBe(936.96);
    expect(resolveConversionRate(rates, 'USD', 'VES')).toBe(936.96);
  });

  it('uses inverse rates when only the opposite pair is registered', () => {
    expect(resolveConversionRate(rates, 'VES', 'USD')).toBeCloseTo(1 / 936.96, 10);
    expect(resolveConversionRateDetails(rates, 'VES', 'USD')?.kind).toBe('inverse');
  });

  it('uses a common pivot currency when there is no direct or inverse rate', () => {
    expect(resolveConversionRate(rates, 'VES', 'COP')).toBeCloseTo(4100 / 936.96, 10);
    expect(resolveConversionRateDetails(rates, 'VES', 'COP')?.kind).toBe('pivot');
  });

  it('returns identity for the same currency and null when no rate exists', () => {
    expect(resolveConversionRateDetails(rates, 'USD', 'USD')).toMatchObject({
      rate: 1,
      kind: 'identity',
    });
    expect(resolveConversionRate([], 'USD', 'VES')).toBeNull();
  });

  it('finds multi-hop conversions through registered currencies', () => {
    expect(resolveConversionRate(rates, 'EUR', 'COP')).toBeCloseTo((1000 / 936.96) * 4100, 10);
    expect(resolveConversionRateDetails(rates, 'EUR', 'COP')?.kind).toBe('pivot');
  });

  it('ignores invalid, zero, negative and stale invalid-date rates', () => {
    expect(
      resolveConversionRate(
        [
          { fromCurrency: 'USD', toCurrency: 'VES', rate: 0, date: '2026-12-09' },
          { fromCurrency: 'USD', toCurrency: 'VES', rate: -1, date: '2026-12-10' },
          { fromCurrency: 'USD', toCurrency: 'VES', rate: Number.NaN, date: '2026-12-11' },
        ],
        'USD',
        'VES',
      ),
    ).toBeNull();
  });
});
