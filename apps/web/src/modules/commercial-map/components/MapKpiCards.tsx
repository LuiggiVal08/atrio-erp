import { useTranslation } from '@/shared/hooks/useTranslation';

import type { CommercialMapResponse } from '../types';

interface Props {
  summary?: CommercialMapResponse['summary'];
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

function Card({
  label,
  value,
  hint,
  loading,
  loadingText,
}: {
  label: string;
  value: string;
  hint: string;
  loading?: boolean;
  loadingText: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface px-4 py-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{label}</p>
      <div className="mt-2 text-2xl font-semibold text-text-primary">
        {loading ? (
          <span className="inline-block h-7 w-20 animate-pulse rounded bg-surface-secondary" />
        ) : (
          value
        )}
      </div>
      <p className="mt-1 text-xs text-text-secondary">{loading ? loadingText : hint}</p>
    </div>
  );
}

export function MapKpiCards({ summary, isLoading }: Props) {
  const { t, locale } = useTranslation();
  const numberFormatter = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-VE');
  const formatNumber = (value: number) => numberFormatter.format(value);
  const top = summary?.topSalesFlow;

  const totalClients = (summary?.clientsGeoCount ?? 0) + (summary?.clientsWithoutLocation ?? 0);
  let clientsHint = t('commercialMap.kpi.clientsHint');
  if (summary && totalClients > 0) {
    const percent = ((summary.clientsGeoCount / totalClients) * 100).toFixed(1);
    clientsHint = t('commercialMap.kpi.clientsGeoPercent', { percent });
    if (summary.clientsWithoutLocation > 0) {
      clientsHint += ` · ${t('commercialMap.kpi.clientsNoLocation', {
        count: formatNumber(summary.clientsWithoutLocation),
      })}`;
    }
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Card
        label={t('commercialMap.kpi.branches')}
        value={formatNumber(summary?.branchesCount ?? 0)}
        hint={
          summary?.branchesCount
            ? t('commercialMap.kpi.branchesHint')
            : t('commercialMap.kpi.branchesNoGeo')
        }
        loading={isLoading}
        loadingText={t('commercialMap.kpi.loading')}
      />
      <Card
        label={t('commercialMap.kpi.vendors')}
        value={formatNumber(summary?.vendorsCount ?? 0)}
        hint={
          summary?.vendorsCount
            ? t('commercialMap.kpi.vendorsActive', { count: formatNumber(summary.vendorsCount) })
            : t('commercialMap.kpi.vendorsNoGeo')
        }
        loading={isLoading}
        loadingText={t('commercialMap.kpi.loading')}
      />
      <Card
        label={t('commercialMap.kpi.clients')}
        value={formatNumber(summary?.clientsGeoCount ?? 0)}
        hint={clientsHint}
        loading={isLoading}
        loadingText={t('commercialMap.kpi.loading')}
      />
      <Card
        label={t('commercialMap.kpi.topFlow')}
        value={top ? top.zoneLabel : t('commercialMap.kpi.topFlowNoData')}
        hint={
          top
            ? t('commercialMap.kpi.topFlowHint', {
                percent: top.percent.toFixed(1),
                value: formatMoney(top.value),
              })
            : t('commercialMap.kpi.topFlowEmpty')
        }
        loading={isLoading}
        loadingText={t('commercialMap.kpi.loading')}
      />
    </div>
  );
}
