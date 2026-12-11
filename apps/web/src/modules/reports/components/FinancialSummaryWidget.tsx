import { ArrowDownLeft, ArrowUpRight, Scale } from 'lucide-react';

import { AnimatedBar } from '@/core/components/AnimatedBar';
import { CardSkeleton } from '@/core/components/CardSkeleton';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';

import { useFinancialSummary } from '../hooks/useDashboard';
import { useReportsStore } from '../store/reports-store';

export function FinancialSummaryWidget() {
  const dateRange = useReportsStore((state) => state.dateRange);
  const { data, isLoading } = useFinancialSummary(dateRange.from, dateRange.to);
  const baseCurrency = useBaseCurrency();
  const { t } = useTranslation();

  if (isLoading) {
    return <CardSkeleton lines={4} />;
  }

  if (!data) {
    return (
      <div className="flex h-full min-h-40 items-center justify-center text-sm text-text-secondary">
        {t('reports.dashboard.financialNoData')}
      </div>
    );
  }

  const rows = [
    {
      key: 'income',
      label: t('reports.dashboard.financialIncome'),
      value: data.income,
      icon: <ArrowDownLeft size={16} aria-hidden="true" />,
      className: 'text-success',
    },
    {
      key: 'expenses',
      label: t('reports.dashboard.financialExpenses'),
      value: data.expenses,
      icon: <ArrowUpRight size={16} aria-hidden="true" />,
      className: 'text-error',
    },
  ];

  const flow = data.income + data.expenses;
  const incomeShare = flow > 0 ? (data.income / flow) * 100 : 0;
  const flowLabel = `${rows[0].label}: ${Math.round(incomeShare)}% · ${rows[1].label}: ${Math.round(100 - incomeShare)}%`;

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="space-y-2">
        {rows.map((row) => (
          <div
            key={row.key}
            className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-hover/40 p-2.5"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className={`shrink-0 ${row.className}`}>{row.icon}</span>
              <span title={row.label} className="truncate text-xs text-text-secondary">
                {row.label}
              </span>
            </div>
            <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-text-primary">
              {formatMoney(row.value, baseCurrency)}
            </span>
          </div>
        ))}
      </div>

      {flow > 0 && (
        <div
          role="img"
          aria-label={flowLabel}
          className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-surface-hover"
        >
          <AnimatedBar value={incomeShare} className="h-full rounded-full bg-success" />
          <AnimatedBar value={100 - incomeShare} className="h-full rounded-full bg-error" />
        </div>
      )}

      <div className="rounded-xl border border-border bg-surface-hover/50 p-3">
        <div className="flex items-center gap-2 text-text-secondary">
          <Scale size={16} aria-hidden="true" />
          <span className="text-xs font-medium text-text-secondary">
            {t('reports.dashboard.financialBalance')}
          </span>
        </div>
        <p className="mt-1 truncate font-mono text-xl font-bold tabular-nums text-text-primary">
          {formatMoney(data.balance, baseCurrency)}
        </p>
      </div>

      <dl className="mt-auto space-y-1 text-[11px] text-text-secondary">
        <div className="flex items-center justify-between gap-2">
          <dt className="truncate">{t('reports.dashboard.financialSales')}</dt>
          <dd className="shrink-0 font-mono tabular-nums">
            {formatMoney(data.breakdown.salesIncome, baseCurrency)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="truncate">{t('reports.dashboard.financialPurchases')}</dt>
          <dd className="shrink-0 font-mono tabular-nums">
            {formatMoney(data.breakdown.purchaseExpenses, baseCurrency)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="truncate">{t('reports.dashboard.financialPettyCash')}</dt>
          <dd className="shrink-0 font-mono tabular-nums">
            {formatMoney(data.breakdown.pettyCashExpenses, baseCurrency)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
