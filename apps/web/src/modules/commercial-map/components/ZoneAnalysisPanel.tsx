import { useTranslation } from '@/shared/hooks/useTranslation';

import type { CommercialMapMetric, ZoneRankingItem } from '../types';

interface Props {
  ranking: ZoneRankingItem[];
  metric: CommercialMapMetric;
  isLoading?: boolean;
}

const moneyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

function formatMoney(value: number): string {
  return moneyFormatter.format(value);
}

export function ZoneAnalysisPanel({ ranking, metric, isLoading }: Props) {
  const { t, locale } = useTranslation();
  const numberFormatter = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-VE');

  const formatMetric = (value: number): string => {
    if (metric === 'orders') {
      return t('commercialMap.zone.ordersUnit', { count: numberFormatter.format(value) });
    }
    if (metric === 'clients') {
      return t('commercialMap.zone.customersUnit', { count: numberFormatter.format(value) });
    }
    return formatMoney(value);
  };

  const subtitleKey =
    metric === 'orders'
      ? 'commercialMap.zone.subtitleOrders'
      : metric === 'clients'
        ? 'commercialMap.zone.subtitleClients'
        : 'commercialMap.zone.subtitleRevenue';

  return (
    <aside className="flex min-h-[260px] flex-col rounded-xl border border-border bg-surface p-4">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-text-primary">
          {t('commercialMap.zone.title')}
        </h2>
        <p className="text-xs text-text-secondary">
          {t('commercialMap.zone.rankingBy', { metric: t(subtitleKey) })}
        </p>
      </div>

      <div className="flex-1 space-y-3">
        {isLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-border/60 p-3">
              <div className="h-4 w-2/3 animate-pulse rounded bg-surface-secondary" />
              <div className="h-2 w-full animate-pulse rounded bg-surface-secondary" />
            </div>
          ))
        ) : ranking.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-text-secondary">
            {t('commercialMap.zone.empty')}
          </div>
        ) : (
          ranking.map((item) => (
            <div
              key={`${item.rank}-${item.zoneLabel}`}
              className="rounded-lg border border-border/70 p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text-primary">
                    <span className="mr-2 text-text-muted">{item.rank}.</span>
                    {item.zoneLabel}
                  </p>
                  <p className="mt-1 text-xs text-text-secondary">{formatMetric(item.value)}</p>
                </div>
                <span className="shrink-0 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                  {item.percent.toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${Math.max(0, Math.min(100, item.percent))}%` }}
                />
              </div>
            </div>
          ))
        )}
      </div>

      <div className="mt-4 border-t border-border pt-3">
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-text-muted">
          {t('commercialMap.zone.legend')}
        </p>
        <div className="space-y-1.5 text-xs text-text-secondary">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            {t('commercialMap.zone.legendBranch')}
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
            {t('commercialMap.zone.legendVendor')}
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-violet-500" />
            {t('commercialMap.zone.legendClient')}
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-6 rounded-sm bg-gradient-to-r from-green-400 via-yellow-400 to-red-500" />
            {t('commercialMap.zone.legendHeatmap')}
          </div>
        </div>
      </div>
    </aside>
  );
}
