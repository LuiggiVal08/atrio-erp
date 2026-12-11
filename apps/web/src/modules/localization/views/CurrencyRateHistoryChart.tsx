import { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { useTranslation } from '@/shared/hooks/useTranslation';

import type { CurrencyRate } from '../hooks/useCurrencyRates';

type PresetRange = 'week' | '90days' | 'year';
type SelectedRange = PresetRange | 'custom';

interface CurrencyRateHistoryChartProps {
  rates: CurrencyRate[];
  baseCurrency: string;
  currencies: string[];
}

interface RateHistoryPoint {
  date: string;
  timestamp: number;
  [currency: string]: number | string;
}

const SERIES_COLORS = [
  'var(--accent-main)',
  'var(--status-info)',
  'var(--accent-secondary)',
  'var(--status-warning)',
  'var(--status-error)',
  'var(--status-success)',
];

const RANGE_OPTIONS: Array<{ value: SelectedRange; labelKey: string }> = [
  { value: 'week', labelKey: 'localization.currencyRate.historyRangeWeek' },
  { value: '90days', labelKey: 'localization.currencyRate.historyRange90Days' },
  { value: 'year', labelKey: 'localization.currencyRate.historyRangeYear' },
  { value: 'custom', labelKey: 'localization.currencyRate.historyRangeCustom' },
];

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getRateHistoryPresetDates(
  range: PresetRange,
  now: Date = new Date(),
): { startDate: string; endDate: string } {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end);

  if (range === 'week') start.setUTCDate(start.getUTCDate() - 6);
  if (range === '90days') start.setUTCDate(start.getUTCDate() - 89);
  if (range === 'year') start.setUTCFullYear(start.getUTCFullYear() - 1);

  return { startDate: toDateKey(start), endDate: toDateKey(end) };
}

export function buildRateHistoryChartData(
  rates: CurrencyRate[],
  currencies: string[],
  baseCurrency: string,
  startDate: string,
  endDate: string,
): RateHistoryPoint[] {
  const referenceCurrencies = new Set(currencies);
  const pointsByDate = new Map<string, RateHistoryPoint>();

  for (const rate of rates) {
    const date = rate.date.slice(0, 10);
    if (
      rate.toCurrency !== baseCurrency ||
      !referenceCurrencies.has(rate.fromCurrency) ||
      date < startDate ||
      date > endDate ||
      !Number.isFinite(rate.rate)
    ) {
      continue;
    }

    const point = pointsByDate.get(date) ?? {
      date,
      timestamp: Date.parse(`${date}T00:00:00Z`),
    };
    point[rate.fromCurrency] = rate.rate;
    pointsByDate.set(date, point);
  }

  return [...pointsByDate.values()].sort((left, right) => left.timestamp - right.timestamp);
}

function formatRate(value: number, locale: string): string {
  return new Intl.NumberFormat(locale || 'es', { maximumFractionDigits: 6 }).format(value);
}

function formatDate(value: string | number, locale: string, dense = false): string {
  const date = typeof value === 'number' ? new Date(value) : new Date(`${value}T12:00:00Z`);
  return new Intl.DateTimeFormat(
    locale || 'es',
    dense
      ? { day: '2-digit', month: 'short', timeZone: 'UTC' }
      : { dateStyle: 'medium', timeZone: 'UTC' },
  ).format(date);
}

export function CurrencyRateHistoryChart({
  rates,
  baseCurrency,
  currencies,
}: CurrencyRateHistoryChartProps) {
  const { t, locale } = useTranslation();
  const initialDates = useMemo(() => getRateHistoryPresetDates('week'), []);
  const [selectedRange, setSelectedRange] = useState<SelectedRange>('week');
  const [startDate, setStartDate] = useState(initialDates.startDate);
  const [endDate, setEndDate] = useState(initialDates.endDate);
  const [selectedCurrencies, setSelectedCurrencies] = useState(currencies);

  useEffect(() => {
    setSelectedCurrencies(currencies);
  }, [currencies]);

  const rangeIsValid = Boolean(startDate && endDate && startDate <= endDate);
  const visibleCurrencies = useMemo(
    () => currencies.filter((currency) => selectedCurrencies.includes(currency)),
    [currencies, selectedCurrencies],
  );
  const chartData = useMemo(
    () =>
      rangeIsValid
        ? buildRateHistoryChartData(rates, visibleCurrencies, baseCurrency, startDate, endDate)
        : [],
    [baseCurrency, endDate, rates, rangeIsValid, startDate, visibleCurrencies],
  );
  const showDots = chartData.length <= 31;

  const selectRange = (range: SelectedRange) => {
    setSelectedRange(range);
    if (range !== 'custom') {
      const dates = getRateHistoryPresetDates(range);
      setStartDate(dates.startDate);
      setEndDate(dates.endDate);
    }
  };

  const toggleCurrency = (currency: string) => {
    setSelectedCurrencies((current) =>
      current.includes(currency)
        ? current.filter((value) => value !== currency)
        : [...current, currency],
    );
  };

  return (
    <section className="rounded-lg border border-border bg-surface p-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-sm font-bold text-text-primary">
            {t('localization.currencyRate.historyChartTitle')}
          </h2>
          <p className="mt-1 text-xs text-text-secondary">
            {t('localization.currencyRate.historyChartDescription')}
          </p>
        </div>
        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label={t('localization.currencyRate.historyRangeLabel')}
        >
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={selectedRange === option.value}
              onClick={() => selectRange(option.value)}
              className={`rounded-md border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                selectedRange === option.value
                  ? 'border-accent bg-accent-alpha text-accent'
                  : 'border-border text-text-secondary hover:text-text-primary'
              }`}
            >
              {t(option.labelKey)}
            </button>
          ))}
        </div>
      </div>

      {selectedRange === 'custom' && (
        <div className="mt-4 flex flex-wrap gap-3">
          <label className="space-y-1 text-xs text-text-secondary">
            <span>{t('localization.currencyRate.historyStartDate')}</span>
            <input
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className="block rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </label>
          <label className="space-y-1 text-xs text-text-secondary">
            <span>{t('localization.currencyRate.historyEndDate')}</span>
            <input
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className="block rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </label>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
        {currencies.map((currency, index) => (
          <label
            key={currency}
            className="inline-flex cursor-pointer items-center gap-2 text-xs text-text-secondary"
          >
            <input
              type="checkbox"
              checked={visibleCurrencies.includes(currency)}
              onChange={() => toggleCurrency(currency)}
              className="h-3.5 w-3.5 accent-accent"
            />
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }}
            />
            <span>{currency}</span>
          </label>
        ))}
      </div>

      {!rangeIsValid ? (
        <p role="alert" className="mt-4 text-sm text-error">
          {t('localization.currencyRate.historyInvalidRange')}
        </p>
      ) : currencies.length === 0 ? (
        <p className="mt-4 flex min-h-64 items-center justify-center text-sm text-text-secondary">
          {t('localization.currencyRate.historyNoCurrencies')}
        </p>
      ) : visibleCurrencies.length === 0 ? (
        <p className="mt-4 flex min-h-64 items-center justify-center text-sm text-text-secondary">
          {t('localization.currencyRate.historyNoSeriesSelected')}
        </p>
      ) : chartData.length === 0 ? (
        <p className="mt-4 flex min-h-64 items-center justify-center text-sm text-text-secondary">
          {t('localization.currencyRate.historyNoData')}
        </p>
      ) : (
        <div
          className="mt-4 h-64 min-w-0"
          role="img"
          aria-label={t('localization.currencyRate.historyChartTitle')}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-thin)" vertical={false} />
              <XAxis
                dataKey="timestamp"
                type="number"
                scale="time"
                domain={['dataMin', 'dataMax']}
                tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                axisLine={{ stroke: 'var(--border-thin)' }}
                tickLine={false}
                tickFormatter={(value: number) => formatDate(value, locale, true)}
                minTickGap={12}
              />
              <YAxis
                width={64}
                tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(value: number) => formatRate(value, locale)}
              />
              <Tooltip
                cursor={{ stroke: 'var(--border-thin)', strokeDasharray: '3 3' }}
                contentStyle={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-thin)',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                labelFormatter={(value) => formatDate(Number(value), locale)}
                formatter={(value, name) => [
                  `${formatRate(Number(value ?? 0), locale)} ${baseCurrency}`,
                  `1 ${String(name ?? '')} =`,
                ]}
              />
              {visibleCurrencies.map((currency) => (
                <Line
                  key={currency}
                  type="linear"
                  dataKey={currency}
                  name={currency}
                  stroke={SERIES_COLORS[currencies.indexOf(currency) % SERIES_COLORS.length]}
                  strokeWidth={2}
                  dot={showDots ? { r: 2, strokeWidth: 0 } : false}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
