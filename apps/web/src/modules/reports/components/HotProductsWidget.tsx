import { Flame, AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';

import { CardSkeleton } from '@/core/components/CardSkeleton';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { useHotProducts } from '../hooks/useDashboard';

export function HotProductsWidget() {
  const { data, isLoading } = useHotProducts(8);
  const { t } = useTranslation();

  if (isLoading) {
    return <CardSkeleton lines={6} />;
  }

  if (!data || data.length === 0) {
    return (
      <div className="flex h-full min-h-48 items-center justify-center text-sm text-text-secondary">
        {t('reports.dashboard.hotProductsEmpty')}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <ul className="min-h-0 flex-1 space-y-2 overflow-auto pr-1">
        {data.map((item) => (
          <li
            key={item.productId}
            className="flex items-center gap-3 rounded-xl border border-border bg-surface-hover/40 p-2.5"
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                item.belowMinStock ? 'bg-warning/15 text-warning' : 'bg-error/10 text-error'
              }`}
              aria-hidden="true"
            >
              {item.belowMinStock ? <AlertTriangle size={16} /> : <Flame size={16} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-text-primary">{item.product}</p>
              <p className="truncate text-xs text-text-secondary">
                {item.sku || '—'} · {t('reports.dashboard.hotSold30')}: {item.soldLast30Days}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-xs font-semibold text-text-primary">
                {t('reports.dashboard.hotStock')}: {item.currentStock}
              </p>
              <p className="text-[11px] text-text-secondary">
                {item.daysOfStock !== null
                  ? `${t('reports.dashboard.hotDays')}: ${item.daysOfStock}`
                  : '—'}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <Link
        to="/inventory/products"
        className="mt-2 inline-flex min-h-9 items-center text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {t('common.viewAll')} →
      </Link>
    </div>
  );
}
