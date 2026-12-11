import { ArrowRight, ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { TableSkeleton } from '@/core/components/TableSkeleton';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { useLowStock } from '../hooks/useDashboard';

type SortKey = 'product' | 'sku' | 'warehouse' | 'quantity';

export function LowStockTable() {
  const { data, isLoading } = useLowStock();
  const { t } = useTranslation();
  const [sortKey, setSortKey] = useState<SortKey>('quantity');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const rows = useMemo(() => {
    const base = data ?? [];
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...base].sort(
      (a, b) => dir * compareSortValues((a as any)[sortKey], (b as any)[sortKey]),
    );
  }, [data, sortKey, sortDir]);
  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'quantity' ? 'asc' : 'asc');
    }
  };
  const SortIcon = ({ col }: { col: SortKey }) =>
    sortKey !== col ? (
      <ChevronsUpDown size={12} className="text-text-secondary" aria-hidden="true" />
    ) : sortDir === 'asc' ? (
      <ChevronUp size={12} className="text-accent" aria-hidden="true" />
    ) : (
      <ChevronDown size={12} className="text-accent" aria-hidden="true" />
    );

  if (isLoading) {
    return (
      <div className="overflow-x-auto">
        <TableSkeleton rows={4} columns={5} />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center text-sm text-text-secondary">
        {t('reports.dashboard.lowStockEmpty')}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs font-medium text-text-secondary">
            <th className="pb-2 pr-4">
              <button
                type="button"
                onClick={() => toggleSort('product')}
                className="inline-flex items-center gap-1 hover:text-text-primary"
              >
                <span>{t('reports.dashboard.lowStockProduct')}</span>
                <SortIcon col="product" />
              </button>
            </th>
            <th className="pb-2 pr-4">
              <button
                type="button"
                onClick={() => toggleSort('sku')}
                className="inline-flex items-center gap-1 hover:text-text-primary"
              >
                <span>{t('reports.dashboard.lowStockSku')}</span>
                <SortIcon col="sku" />
              </button>
            </th>
            <th className="pb-2 pr-4">
              <button
                type="button"
                onClick={() => toggleSort('warehouse')}
                className="inline-flex items-center gap-1 hover:text-text-primary"
              >
                <span>{t('reports.dashboard.lowStockWarehouse')}</span>
                <SortIcon col="warehouse" />
              </button>
            </th>
            <th className="pb-2 pr-4 text-right">
              <button
                type="button"
                onClick={() => toggleSort('quantity')}
                className="ml-auto inline-flex items-center gap-1 hover:text-text-primary"
              >
                <span>{t('reports.dashboard.lowStockQuantity')}</span>
                <SortIcon col="quantity" />
              </button>
            </th>
            <th className="pb-2 text-right">
              <span className="sr-only">{t('reports.dashboard.lowStockView')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((item, i) => (
            <tr
              key={`${item.sku}-${item.warehouse}-${i}`}
              className="border-b border-border/50 text-text-primary transition-colors hover:bg-surface-hover"
            >
              <td className="max-w-[16rem] py-2 pr-4 font-medium">
                <span className="block truncate" title={item.product}>
                  {item.product}
                </span>
              </td>
              <td className="max-w-[10rem] py-2 pr-4 font-mono text-xs text-text-secondary">
                <span className="block truncate" title={item.sku}>
                  {item.sku}
                </span>
              </td>
              <td className="max-w-[10rem] py-2 pr-4 text-text-secondary">
                <span className="block truncate" title={item.warehouse}>
                  {item.warehouse}
                </span>
              </td>
              <td className="py-2 pr-4 text-right">
                <StockPill quantity={item.quantity} />
              </td>
              <td className="py-2 text-right">
                <Link
                  to={`/inventory/reorder-points?focus=low-stock&sku=${encodeURIComponent(item.sku)}`}
                  aria-label={`${t('reports.dashboard.lowStockView')} ${item.product}`}
                  className="inline-flex min-h-7 min-w-7 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-active hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StockPill({ quantity }: { quantity: number }) {
  const critical = quantity <= 3;
  return (
    <span
      className={`inline-flex min-w-8 justify-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
        critical
          ? 'border-error/30 bg-error/10 text-error'
          : 'border-warning/30 bg-warning/10 text-warning'
      }`}
    >
      {quantity}
    </span>
  );
}
