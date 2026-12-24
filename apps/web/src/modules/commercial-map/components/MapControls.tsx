import { useTranslation } from '@/shared/hooks/useTranslation';

import type { CommercialMapMetric, CommercialMapPeriod, MapLayersState } from '../types';

interface BranchOption {
  id: string;
  name: string;
  code?: string | null;
}

interface Props {
  layers: MapLayersState;
  metric: CommercialMapMetric;
  period: CommercialMapPeriod;
  branches: BranchOption[];
  branchId: string;
  radiusKm: number;
  onLayersChange: (next: MapLayersState) => void;
  onMetricChange: (metric: CommercialMapMetric) => void;
  onPeriodChange: (period: CommercialMapPeriod) => void;
  onBranchChange: (branchId: string) => void;
  onRadiusChange: (radiusKm: number) => void;
}

const LAYER_LABEL_KEYS: Array<{ key: keyof MapLayersState; labelKey: string }> = [
  { key: 'branches', labelKey: 'commercialMap.controls.layerBranches' },
  { key: 'vendors', labelKey: 'commercialMap.controls.layerVendors' },
  { key: 'clients', labelKey: 'commercialMap.controls.layerClients' },
  { key: 'heatmap', labelKey: 'commercialMap.controls.layerHeatmap' },
];

const fieldLabelClass = 'text-xs font-medium uppercase tracking-wide text-text-muted';
const selectClass =
  'rounded-md border border-border bg-surface px-2 py-1.5 text-sm text-text-primary';

export function MapControls({
  layers,
  metric,
  period,
  branches,
  branchId,
  radiusKm,
  onLayersChange,
  onMetricChange,
  onPeriodChange,
  onBranchChange,
  onRadiusChange,
}: Props) {
  const { t } = useTranslation();

  const toggle = (key: keyof MapLayersState) => {
    onLayersChange({ ...layers, [key]: !layers[key] });
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className={fieldLabelClass}>{t('commercialMap.controls.layers')}</span>
        {LAYER_LABEL_KEYS.map(({ key, labelKey }) => (
          <label
            key={key}
            className="inline-flex cursor-pointer items-center gap-2 text-sm text-text-secondary"
          >
            <input
              type="checkbox"
              checked={layers[key]}
              onChange={() => toggle(key)}
              className="h-4 w-4 rounded border-border accent-emerald-600"
            />
            <span>{t(labelKey)}</span>
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="cm-metric" className={fieldLabelClass}>
            {t('commercialMap.controls.metric')}
          </label>
          <select
            id="cm-metric"
            value={metric}
            onChange={(e) => onMetricChange(e.target.value as CommercialMapMetric)}
            className={selectClass}
          >
            <option value="revenue">{t('commercialMap.controls.metricRevenue')}</option>
            <option value="orders">{t('commercialMap.controls.metricOrders')}</option>
            <option value="clients">{t('commercialMap.controls.metricClients')}</option>
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cm-period" className={fieldLabelClass}>
            {t('commercialMap.controls.period')}
          </label>
          <select
            id="cm-period"
            value={period}
            onChange={(e) => onPeriodChange(e.target.value as CommercialMapPeriod)}
            className={selectClass}
          >
            <option value="30d">{t('commercialMap.controls.period30d')}</option>
            <option value="90d">{t('commercialMap.controls.period90d')}</option>
            <option value="365d">{t('commercialMap.controls.period365d')}</option>
            <option value="year">{t('commercialMap.controls.periodYear')}</option>
          </select>
        </div>

        <div className="flex min-w-[200px] flex-col gap-1">
          <label htmlFor="cm-branch" className={fieldLabelClass}>
            {t('commercialMap.controls.branch')}
          </label>
          <select
            id="cm-branch"
            value={branchId}
            onChange={(e) => onBranchChange(e.target.value)}
            className={selectClass}
          >
            <option value="">{t('commercialMap.controls.allBranches')}</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
                {branch.code ? ` (${branch.code})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="flex min-w-[200px] flex-col gap-1">
          <label htmlFor="cm-radius" className={fieldLabelClass}>
            {t('commercialMap.controls.radius')}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="cm-radius"
              type="range"
              min={1}
              max={100}
              step={1}
              value={radiusKm}
              aria-valuetext={t('commercialMap.controls.radiusValue', { km: radiusKm })}
              onChange={(e) => onRadiusChange(Number(e.target.value))}
              className="h-2 w-36 accent-emerald-600"
            />
            <span className="whitespace-nowrap text-sm text-text-secondary">
              {t('commercialMap.controls.radiusValue', { km: radiusKm })}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
