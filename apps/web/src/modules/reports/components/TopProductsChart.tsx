import { useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { formatMoney } from '@/shared/lib/format';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { accentOptions, useThemeStore } from '@/core/store/theme-store';
import { useTopProducts } from '../hooks/useDashboard';
import { Skeleton } from '@/core/components/Skeleton';

type ProductsMode = 'desc' | 'asc';

export function TopProductsChart() {
  const baseCurrency = useBaseCurrency();
  const { t } = useTranslation();
  const primaryAccent = useThemeStore((state) => state.primary);
  const accentColor = accentOptions.find((option) => option.id === primaryAccent)?.color ?? '#5B8FF7';
  const [mode, setMode] = useState<ProductsMode>('desc');
  const { data, isLoading } = useTopProducts(8, mode);

  if (isLoading) {
    return (
      <div
        role="status"
        aria-busy="true"
        className="flex h-full min-h-64 flex-col justify-center gap-3 rounded-xl border border-border bg-surface p-4"
      >
        <span className="sr-only">{t('reports.dashboard.topProductsLoading')}</span>
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} variant="rect" height={12} width={`${90 - i * 8}%`} />
        ))}
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="flex h-full min-h-64 items-center justify-center text-sm text-text-secondary">
        {t('reports.dashboard.topProductsEmpty')}
      </div>
    );
  }

  const formatted = data.map((d) => ({
    ...d,
    name: d.product.length > 20 ? d.product.slice(0, 20) + '...' : d.product,
    total: Number(d.total),
  }));

  return (
    <div className="flex h-full min-h-64 flex-col gap-2">
      <div
        role="group"
        aria-label={t('reports.dashboard.topProductsMode')}
        className="inline-flex shrink-0 self-start rounded-lg border border-border bg-surface p-0.5 text-xs"
      >
        <button
          type="button"
          aria-pressed={mode === 'desc'}
          onClick={() => setMode('desc')}
          className="rounded-md px-2.5 py-1 font-medium transition-colors aria-pressed:bg-accent aria-pressed:text-on-accent"
        >
          {t('reports.dashboard.topProductsTop')}
        </button>
        <button
          type="button"
          aria-pressed={mode === 'asc'}
          onClick={() => setMode('asc')}
          className="rounded-md px-2.5 py-1 font-medium transition-colors aria-pressed:bg-accent aria-pressed:text-on-accent"
        >
          {t('reports.dashboard.topProductsBottom')}
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={formatted}
            layout="vertical"
            margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-thin)" horizontal={false} />
            <XAxis
              type="number"
              tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
              axisLine={{ stroke: 'var(--border-thin)' }}
              tickLine={false}
              tickFormatter={(v: number) =>
                v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v.toFixed(0)
              }
            />
            <YAxis
              dataKey="name"
              type="category"
              tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
              axisLine={false}
              tickLine={false}
              width={110}
            />
            <Tooltip
              cursor={{ fill: accentColor, fillOpacity: 0.12 }}
              contentStyle={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-thin)',
                borderRadius: '8px',
                fontSize: '12px',
              }}
              formatter={(value: any) => [
                formatMoney(Number(value), baseCurrency),
                t('reports.dashboard.topProductsTotal'),
              ]}
            />
            <Bar
              dataKey="total"
              fill={accentColor}
              radius={[0, 4, 4, 0]}
              maxBarSize={20}
              isAnimationActive
              animationDuration={600}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
