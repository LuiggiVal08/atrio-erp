import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { CardSkeleton } from '@/core/components/CardSkeleton';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';

import type { DestinationSummary, DestinationType } from '../hooks/useDestinationSummary';

const COLORS: Record<DestinationType, string> = {
  CASH_DRAWER: 'var(--status-success)',
  BANK_ACCOUNT: 'var(--status-info)',
  WALLET: 'var(--accent-secondary)',
};

const SERIES: Array<{
  key: 'cash' | 'bank' | 'wallet';
  destination: DestinationType;
  labelKey: string;
}> = [
  { key: 'cash', destination: 'CASH_DRAWER', labelKey: 'cash.destinationMix.cash' },
  { key: 'bank', destination: 'BANK_ACCOUNT', labelKey: 'cash.destinationMix.bank' },
  { key: 'wallet', destination: 'WALLET', labelKey: 'cash.destinationMix.wallet' },
];

interface DestinationMixChartProps {
  data?: DestinationSummary;
  isLoading?: boolean;
  isFetching?: boolean;
  heightClass?: string;
  className?: string;
}

function parseDay(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

function dayLabel(value: string, locale: string, dense: boolean): string {
  return new Intl.DateTimeFormat(
    locale,
    dense ? { day: '2-digit', month: 'short' } : { weekday: 'short', day: '2-digit' },
  ).format(parseDay(value));
}

function amountTick(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(0)}k`;
  return String(Math.round(value));
}

export function DestinationMixChart({
  data,
  isLoading,
  isFetching,
  heightClass = 'h-64',
  className = '',
}: DestinationMixChartProps) {
  const { t, locale } = useTranslation();
  const baseCurrency = useBaseCurrency();

  if (isLoading) {
    return (
      <div role="status" aria-busy="true" className={className}>
        <span className="sr-only">{t('cash.destinationMix.loading')}</span>
        <CardSkeleton lines={4} />
      </div>
    );
  }

  const hasData = Boolean(data?.days.some((day) => day.total > 0));
  if (!data || !hasData) {
    return (
      <div
        className={`flex h-full min-h-32 items-center justify-center text-sm text-text-secondary ${className}`}
      >
        {t('cash.destinationMix.empty')}
      </div>
    );
  }

  const currency = data.currency || baseCurrency;
  const days = data.days;
  const dense = days.length > 7;
  const showDots = days.length <= 31;
  const tickInterval = dense ? Math.max(1, Math.ceil(days.length / 8) - 1) : 0;

  return (
    <div className={`flex min-h-0 flex-col gap-3 ${className}`} aria-busy={isFetching || undefined}>
      <div className={`w-full ${heightClass}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={days} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-thin)" vertical={false} />
            <XAxis
              dataKey="date"
              interval={tickInterval}
              tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
              axisLine={{ stroke: 'var(--border-thin)' }}
              tickLine={false}
              tickFormatter={(value: string) => dayLabel(value, locale, dense)}
              minTickGap={8}
            />
            <YAxis
              width={52}
              tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value: number) => amountTick(value)}
            />
            <Tooltip
              cursor={{ stroke: 'var(--border-thin)', strokeDasharray: '3 3' }}
              contentStyle={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-thin)',
                borderRadius: '8px',
                fontSize: '12px',
              }}
              labelFormatter={(value) => dayLabel(String(value ?? ''), locale, false)}
              formatter={(value, name) => [
                formatMoney(Number(value ?? 0), currency),
                String(name ?? ''),
              ]}
            />
            {SERIES.map((series) => (
              <Line
                key={series.key}
                type="monotone"
                dataKey={series.key}
                name={t(series.labelKey)}
                stroke={COLORS[series.destination]}
                strokeWidth={2}
                dot={
                  showDots ? { r: 1.5, strokeWidth: 0, fill: COLORS[series.destination] } : false
                }
                activeDot={{ r: 4 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-text-secondary">
        {SERIES.map((series) => (
          <div key={series.key} className="flex min-w-0 items-center gap-1.5">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: COLORS[series.destination] }}
              aria-hidden="true"
            />
            <span className="font-medium text-text-primary">{t(series.labelKey)}</span>
            <span className="font-semibold text-text-primary">
              {formatMoney(data.totals[series.key], currency)}
            </span>
          </div>
        ))}
        <p className="w-full text-[11px] text-text-secondary">{t('cash.destinationMix.note')}</p>
      </div>
    </div>
  );
}
