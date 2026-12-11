import { normalizeCurrency } from './currency';

export interface CurrencyRateRecord {
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  date: string;
}

export type ConversionRateKind = 'identity' | 'direct' | 'inverse' | 'pivot';

export interface ConversionRateDetails {
  rate: number;
  asOf: string | null;
  kind: ConversionRateKind;
}

interface ConversionEdge {
  to: string;
  multiplier: number;
  asOf: string | null;
  inverse: boolean;
}

function normalizeRateCurrency(code?: string | null): string {
  return normalizeCurrency(code, '').trim().toUpperCase();
}

function rateAmount(rate: CurrencyRateRecord): number {
  return Number(rate.rate);
}

function isPositiveRate(rate: CurrencyRateRecord): boolean {
  const value = rateAmount(rate);
  return Number.isFinite(value) && value > 0;
}

export function getRateTimestamp(value?: string | null): number {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function findLatestRate(
  rates: readonly CurrencyRateRecord[],
  fromCurrency: string,
  toCurrency: string,
): CurrencyRateRecord | undefined {
  const from = normalizeRateCurrency(fromCurrency);
  const to = normalizeRateCurrency(toCurrency);
  let latest: CurrencyRateRecord | undefined;
  let latestTimestamp = -Infinity;

  for (const rate of rates) {
    if (
      normalizeRateCurrency(rate.fromCurrency) !== from ||
      normalizeRateCurrency(rate.toCurrency) !== to
    )
      continue;
    if (!isPositiveRate(rate)) continue;
    const timestamp = getRateTimestamp(rate.date);
    if (!latest || timestamp > latestTimestamp) {
      latest = rate;
      latestTimestamp = timestamp;
    }
  }

  return latest;
}

function latestRatesByPair(rates: readonly CurrencyRateRecord[]): CurrencyRateRecord[] {
  const latest = new Map<string, CurrencyRateRecord>();
  for (const rate of rates) {
    if (!isPositiveRate(rate)) continue;
    const from = normalizeRateCurrency(rate.fromCurrency);
    const to = normalizeRateCurrency(rate.toCurrency);
    if (!from || !to || from === to) continue;
    const key = `${from}->${to}`;
    const current = latest.get(key);
    if (!current || getRateTimestamp(rate.date) > getRateTimestamp(current.date)) {
      latest.set(key, rate);
    }
  }
  return [...latest.values()];
}

function buildConversionGraph(rates: readonly CurrencyRateRecord[]): Map<string, ConversionEdge[]> {
  const graph = new Map<string, ConversionEdge[]>();
  const addEdge = (from: string, edge: ConversionEdge) => {
    const edges = graph.get(from) ?? [];
    edges.push(edge);
    graph.set(from, edges);
  };

  for (const rate of latestRatesByPair(rates)) {
    const from = normalizeRateCurrency(rate.fromCurrency);
    const to = normalizeRateCurrency(rate.toCurrency);
    const value = rateAmount(rate);
    const asOf = rate.date || null;
    addEdge(from, { to, multiplier: value, asOf, inverse: false });
    addEdge(to, { to: from, multiplier: 1 / value, asOf, inverse: true });
  }

  return graph;
}

export function resolveConversionRateDetails(
  rates: readonly CurrencyRateRecord[],
  fromCurrency: string,
  toCurrency: string,
): ConversionRateDetails | null {
  const source = normalizeRateCurrency(fromCurrency);
  const destination = normalizeRateCurrency(toCurrency);
  if (!source || !destination) return null;
  if (source === destination) return { rate: 1, asOf: null, kind: 'identity' };

  const graph = buildConversionGraph(rates);
  const queue: Array<{ currency: string; path: ConversionEdge[] }> = [
    { currency: source, path: [] },
  ];
  const visited = new Set<string>([source]);

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    const edges = graph.get(current.currency) ?? [];
    for (const edge of edges) {
      if (visited.has(edge.to)) continue;
      const path = [...current.path, edge];
      if (edge.to === destination) {
        const rate = path.reduce((product, step) => product * step.multiplier, 1);
        if (!Number.isFinite(rate) || rate <= 0) return null;
        const dates = path
          .map((step) => step.asOf)
          .filter((date): date is string => Boolean(date))
          .sort();
        const kind = path.length === 1 ? (edge.inverse ? 'inverse' : 'direct') : 'pivot';
        return { rate, asOf: dates[0] ?? null, kind };
      }
      visited.add(edge.to);
      queue.push({ currency: edge.to, path });
    }
  }

  return null;
}

export function resolveConversionRate(
  rates: readonly CurrencyRateRecord[],
  fromCurrency: string,
  toCurrency: string,
): number | null {
  return resolveConversionRateDetails(rates, fromCurrency, toCurrency)?.rate ?? null;
}
