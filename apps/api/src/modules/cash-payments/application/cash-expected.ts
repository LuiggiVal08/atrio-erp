import { normalizeCurrency } from '@/common/utils/currency';

export type CurrencyMap = Record<string, number>;

export interface ExpectedCashMovement {
  currency: string;
  type: string;
  amount: number;
  destinationType?: string | null;
}

export interface OpeningCashCount {
  currency: string;
  subtotal: number;
}

export interface CurrencyRateRow {
  fromCurrency: string;
  toCurrency: string;
  rate: number | string;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function computeExpectedByCurrency(
  opening: CurrencyMap,
  openingCounts: OpeningCashCount[],
  movements: ExpectedCashMovement[],
): CurrencyMap {
  const expected: CurrencyMap = Object.entries(opening).reduce<CurrencyMap>(
    (acc, [code, value]) => {
      acc[normalizeCurrency(code)] = round2(value);
      return acc;
    },
    {},
  );

  if (Object.keys(expected).length === 0) {
    for (const count of openingCounts) {
      const code = normalizeCurrency(count.currency);
      expected[code] = round2((expected[code] ?? 0) + count.subtotal);
    }
  }

  for (const movement of movements) {
    if (movement.destinationType && movement.destinationType !== 'CASH_DRAWER') continue;
    const code = normalizeCurrency(movement.currency);
    const delta = movement.type === 'in' ? movement.amount : -movement.amount;
    expected[code] = round2((expected[code] ?? 0) + delta);
  }

  return expected;
}

export function resolveRateFromRows(
  currency: string,
  baseCurrency: string,
  rows: Array<CurrencyRateRow | null | undefined>,
): number {
  const code = normalizeCurrency(currency);
  const base = normalizeCurrency(baseCurrency);
  if (code === base) return 1;

  const usable = rows.filter(
    (row): row is CurrencyRateRow =>
      !!row && Number.isFinite(Number(row.rate)) && Number(row.rate) > 0,
  );
  const direct = usable.find(
    (row) =>
      normalizeCurrency(row.fromCurrency) === code && normalizeCurrency(row.toCurrency) === base,
  );
  if (direct) return Number(direct.rate);

  const inverse = usable.find(
    (row) =>
      normalizeCurrency(row.fromCurrency) === base && normalizeCurrency(row.toCurrency) === code,
  );
  return inverse ? 1 / Number(inverse.rate) : 1;
}

export function resolveRatesToBase(
  currencies: string[],
  baseCurrency: string,
  rows: CurrencyRateRow[],
): CurrencyMap {
  const rates: CurrencyMap = {};
  for (const currency of currencies) {
    const code = normalizeCurrency(currency);
    rates[code] = resolveRateFromRows(code, baseCurrency, rows);
  }
  return rates;
}

export function findCurrenciesWithoutRate(
  currencies: string[],
  baseCurrency: string,
  rows: CurrencyRateRow[],
): string[] {
  const base = normalizeCurrency(baseCurrency);
  return Array.from(new Set(currencies.map((code) => normalizeCurrency(code)))).filter(
    (code) => code !== base && resolveRateFromRows(code, base, rows) === 1,
  );
}

export function convertToBase(amounts: CurrencyMap, rates: CurrencyMap): number {
  return round2(
    Object.entries(amounts).reduce(
      (sum, [code, amount]) => sum + amount * (rates[normalizeCurrency(code)] ?? 1),
      0,
    ),
  );
}
