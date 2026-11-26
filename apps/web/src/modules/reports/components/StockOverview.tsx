import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDashboardSummary } from '../hooks/useDashboard';
import { LowStockTable } from './LowStockTable';
import { CardSkeleton } from '@/core/components/CardSkeleton';
import { useTranslation } from '@/shared/hooks/useTranslation';

export function StockOverview() {
  const { data, isLoading } = useDashboardSummary();
  const { t } = useTranslation();

  if (isLoading) {
    return <CardSkeleton lines={3} />;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-border bg-surface-hover/40 p-3">
          <div className="flex items-center gap-2 text-warning">
            <AlertTriangle size={16} aria-hidden="true" />
            <span className="text-2xl font-bold text-text-primary">{data?.lowStockProducts ?? 0}</span>
          </div>
          <p className="mt-1 text-xs text-text-secondary">{t('reports.dashboard.inventoryLow')}</p>
        </div>
        <div className="rounded-xl border border-border bg-error/5 p-3">
          <div className="flex items-center gap-2 text-error">
            <AlertTriangle size={16} aria-hidden="true" />
            <span className="text-2xl font-bold text-text-primary">{data?.outOfStockProducts ?? 0}</span>
          </div>
          <p className="mt-1 text-xs text-text-secondary">{t('reports.dashboard.outOfStock')}</p>
        </div>
      </div>
      <LowStockTable />
      <Link
        to="/inventory/products"
        className="inline-flex min-h-11 items-center text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {t('common.viewAll')} →
      </Link>
    </div>
  );
}
