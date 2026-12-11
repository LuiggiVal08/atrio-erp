import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';

import { CardSkeleton } from '@/core/components/CardSkeleton';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { useDashboardSummary } from '../hooks/useDashboard';
import { LowStockTable } from './LowStockTable';

export function StockOverview() {
  const { data, isLoading } = useDashboardSummary();
  const { t } = useTranslation();

  if (isLoading) {
    return <CardSkeleton lines={3} />;
  }

  const low = data?.lowStockProducts ?? 0;
  const out = data?.outOfStockProducts ?? 0;
  const risk = low + out;
  const lowDots = risk > 0 ? Math.round((low / risk) * 10) : 0;
  const outDots = risk > 0 ? 10 - lowDots : 0;

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-4 overflow-auto">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-border bg-surface-hover/40 p-3">
            <div className="flex items-center gap-2 text-warning">
              <AlertTriangle size={16} aria-hidden="true" />
              <span className="font-mono text-2xl font-bold tabular-nums text-text-primary">
                {low}
              </span>
            </div>
            <p className="mt-1 text-xs text-text-secondary">
              {t('reports.dashboard.inventoryLow')}
            </p>
            <DotMatrix filled={lowDots} dotClassName="bg-warning" className="mt-2" />
          </div>

          <div
            className={`rounded-xl border p-3 ${out > 0 ? 'border-error/25 bg-error/5' : 'border-border bg-surface-hover/40'}`}
          >
            <div className="flex items-center gap-2 text-error">
              <AlertTriangle size={16} aria-hidden="true" />
              <span className="font-mono text-2xl font-bold tabular-nums text-text-primary">
                {out}
              </span>
            </div>
            <p className="mt-1 text-xs text-text-secondary">{t('reports.dashboard.outOfStock')}</p>
            <DotMatrix filled={outDots} dotClassName="bg-error" className="mt-2" />
          </div>
        </div>
        <LowStockTable />
        <Link
          to="/inventory/reorder-points?focus=low-stock"
          className="inline-flex min-h-11 items-center text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {t('common.viewAll')} →
        </Link>
      </div>
    </div>
  );
}

function DotMatrix({
  filled,
  dotClassName,
  className = '',
}: {
  filled: number;
  dotClassName: string;
  className?: string;
}) {
  return (
    <div aria-hidden="true" className={`flex flex-wrap gap-1 ${className}`}>
      {Array.from({ length: 10 }).map((_, index) => (
        <span
          key={index}
          className={`h-1.5 w-1.5 rounded-full ${index < filled ? dotClassName : 'bg-surface-active'}`}
        />
      ))}
    </div>
  );
}
