import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { formatMoney } from '@/shared/lib/format';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { accentOptions, useThemeStore } from '@/core/store/theme-store';
import { useSalesTrend } from '../hooks/useDashboard';
import { useReportsStore } from '../store/reports-store';
import { Skeleton } from '@/core/components/Skeleton';

export function formatMonthLabel(value: string): string {
  const [year, month] = value.slice(0, 7).split('-').map(Number);
  if (!year || !month) return value;

  return new Date(year, month - 1, 1).toLocaleDateString('es-VE', {
    month: 'short',
    year: '2-digit',
  });
}

export function SalesTrendChart() {
  const baseCurrency = useBaseCurrency();
  const primaryAccent = useThemeStore((state) => state.primary);
  const accentColor = accentOptions.find((option) => option.id === primaryAccent)?.color ?? '#5B8FF7';
  const { dateRange } = useReportsStore();
  const { data, isLoading } = useSalesTrend(dateRange.from, dateRange.to);

  if (isLoading) {
    return (
      <div
        role="status"
        aria-busy="true"
        className="flex h-full min-h-64 items-end gap-2 rounded-xl border border-border bg-surface p-4"
      >
        <span className="sr-only">Cargando tendencia de ventas</span>
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton
            key={i}
            variant="rect"
            className="flex-1"
            height={`${30 + ((i * 37) % 60)}%`}
          />
        ))}
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="flex h-full min-h-64 items-center justify-center text-sm text-text-secondary">
        No hay datos de ventas para el período seleccionado
      </div>
    );
  }

  const formatted = data.map((d) => ({
    ...d,
    date: formatMonthLabel(d.date),
    total: Number(d.total),
  }));

  return (
    <div className="h-full min-h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={formatted} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-thin)" />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
            axisLine={{ stroke: 'var(--border-thin)' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
            axisLine={{ stroke: 'var(--border-thin)' }}
            tickLine={false}
            tickFormatter={(v: number) =>
              v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v.toFixed(0)
            }
          />
          <Tooltip
            cursor={{ fill: accentColor, fillOpacity: 0.12 }}
            contentStyle={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-thin)',
              borderRadius: '8px',
              fontSize: '12px',
            }}
            formatter={(value: any) => [formatMoney(Number(value), baseCurrency), 'Total']}
          />
          <Legend wrapperStyle={{ fontSize: '11px' }} />
          <Bar
            dataKey="total"
            fill={accentColor}
            radius={[4, 4, 0, 0]}
            maxBarSize={40}
            isAnimationActive
            animationDuration={600}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
