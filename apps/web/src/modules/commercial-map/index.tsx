import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { useSidebarStore } from '@/core/store/sidebar-store';
import { useBranches } from '@/modules/inventory/hooks/useBranches';
import { useTranslation } from '@/shared/hooks/useTranslation';
import api from '@/shared/lib/api/client';

import { CommercialMapCanvas } from './CommercialMapCanvas';
import { MapControls } from './components/MapControls';
import { MapHeader } from './components/MapHeader';
import { MapKpiCards } from './components/MapKpiCards';
import { ZoneAnalysisPanel } from './components/ZoneAnalysisPanel';
import type {
  CommercialMapMetric,
  CommercialMapPeriod,
  CommercialMapResponse,
  MapLayersState,
} from './types';
import { buildCommercialMapParams, DEFAULT_LAYERS, filterGeolocated } from './utils';

const PERIOD_DAYS: Record<CommercialMapPeriod, number> = {
  '30d': 30,
  '90d': 90,
  '365d': 365,
  year: 365,
};

function MapContent({
  data,
  layers,
  isInitialLoading,
  radiusKm,
}: {
  data?: CommercialMapResponse;
  layers: MapLayersState;
  isInitialLoading: boolean;
  radiusKm: number;
}) {
  const { t } = useTranslation();
  if (isInitialLoading) {
    return (
      <div className="flex h-full min-h-[420px] items-center justify-center text-sm text-text-secondary">
        {t('commercialMap.loading')}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex h-full min-h-[420px] items-center justify-center text-sm text-text-secondary">
        {t('commercialMap.empty')}
      </div>
    );
  }
  return (
    <CommercialMapCanvas
      branches={layers.branches ? filterGeolocated(data.branches) : []}
      vendors={layers.vendors ? filterGeolocated(data.vendors) : []}
      clients={layers.clients ? filterGeolocated(data.clients) : []}
      heatmap={layers.heatmap ? filterGeolocated(data.heatmap) : []}
      showHeatmap={layers.heatmap}
      withoutLocation={data.summary.withoutLocation}
      radiusKm={radiusKm}
    />
  );
}

export function CommercialMapView() {
  const { setActiveModule } = useSidebarStore();
  const { t } = useTranslation();
  const [layers, setLayers] = useState<MapLayersState>(DEFAULT_LAYERS);
  const [metric, setMetric] = useState<CommercialMapMetric>('revenue');
  const [period, setPeriod] = useState<CommercialMapPeriod>('30d');
  const [branchId, setBranchId] = useState('');
  const [radiusKm, setRadiusKm] = useState(5);
  const { data: branches = [] } = useBranches();

  useEffect(() => {
    setActiveModule('commercial-map');
  }, [setActiveModule]);

  const branchOptions = useMemo(
    () => branches.map((branch) => ({ id: branch.id, name: branch.name, code: branch.code })),
    [branches],
  );

  const params = useMemo(
    () =>
      buildCommercialMapParams(layers, metric, period, {
        branchId: branchId || undefined,
        radiusKm,
      }),
    [layers, metric, period, branchId, radiusKm],
  );

  const query = useQuery<CommercialMapResponse>({
    queryKey: ['commercial-map', params],
    queryFn: async () => {
      const res = await api.get<CommercialMapResponse>('/analytics/commercial-map', { params });
      return res.data;
    },
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  const data = query.data;
  const isInitialLoading = query.isPending && !data;
  const errorMessage =
    (query.error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
    t('commercialMap.error');

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-4">
      <MapHeader />
      <MapKpiCards summary={data?.summary} isLoading={isInitialLoading} />
      <MapControls
        layers={layers}
        metric={metric}
        period={period}
        branches={branchOptions}
        branchId={branchId}
        radiusKm={radiusKm}
        onLayersChange={setLayers}
        onMetricChange={setMetric}
        onPeriodChange={setPeriod}
        onBranchChange={setBranchId}
        onRadiusChange={setRadiusKm}
      />
      {query.isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMessage}
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="relative min-h-[420px] overflow-hidden rounded-xl border border-border bg-surface">
          <MapContent
            data={data}
            layers={layers}
            isInitialLoading={isInitialLoading}
            radiusKm={radiusKm}
          />
          {query.isFetching && data && (
            <div className="absolute right-3 top-3 rounded-md border border-border bg-surface/90 px-2 py-1 text-xs text-text-secondary shadow-sm">
              {t('commercialMap.updating')}
            </div>
          )}
        </div>
        <ZoneAnalysisPanel
          ranking={data?.zoneRanking ?? []}
          metric={metric}
          isLoading={isInitialLoading}
        />
      </div>
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-2 text-sm text-text-secondary">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-medium text-text-primary">
            {t('commercialMap.footer.points', { count: data?.summary.totalPoints ?? 0 })}
          </span>
          <span className="text-text-muted">
            {t('commercialMap.footer.mode')}:{' '}
            {data?.summary.mode === 'aggregated'
              ? t('commercialMap.footer.modeAggregated')
              : t('commercialMap.footer.modeClusters')}
          </span>
        </div>
        <span className="text-text-muted">
          {t('commercialMap.footer.period')}:{' '}
          {period === 'year'
            ? t('commercialMap.footer.periodYear')
            : t('commercialMap.footer.periodDays', { days: PERIOD_DAYS[period] })}
        </span>
      </div>
    </div>
  );
}

export default CommercialMapView;
