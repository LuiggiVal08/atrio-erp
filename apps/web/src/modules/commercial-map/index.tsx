import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { useSidebarStore } from '@/core/store/sidebar-store';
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

const DEFAULT_LAYERS: MapLayersState = {
  branches: true,
  vendors: true,
  clients: true,
  heatmap: true,
};

const PERIOD_DAYS: Record<CommercialMapPeriod, number> = {
  '30d': 30,
  '90d': 90,
  '365d': 365,
};

function periodToRange(period: CommercialMapPeriod): { from: string; to: string } {
  const to = new Date();
  const from = new Date(to);
  from.setDate(to.getDate() - PERIOD_DAYS[period]);
  return { from: from.toISOString(), to: to.toISOString() };
}

function useCommercialMapQuery(
  layers: MapLayersState,
  metric: CommercialMapMetric,
  period: CommercialMapPeriod,
) {
  const { from, to } = useMemo(() => periodToRange(period), [period]);
  const layersParam = useMemo(() => {
    const selected = (Object.keys(layers) as Array<keyof MapLayersState>).filter((k) => layers[k]);
    return selected.length > 0 ? selected.join(',') : 'branches,vendors,clients,heatmap';
  }, [layers]);

  return useQuery<CommercialMapResponse>({
    queryKey: ['commercial-map', { layers: layersParam, metric, from, to }],
    queryFn: async () => {
      const res = await api.get<CommercialMapResponse>('/analytics/commercial-map', {
        params: { layers: layersParam, metric, from, to, mode: 'clusters' },
      });
      return res.data;
    },
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

function MapContent({
  data,
  layers,
  isInitialLoading,
}: {
  data?: CommercialMapResponse;
  layers: MapLayersState;
  isInitialLoading: boolean;
}) {
  if (isInitialLoading) {
    return (
      <div className="flex h-full min-h-[420px] items-center justify-center text-sm text-text-secondary">
        Cargando mapa comercial…
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex h-full min-h-[420px] items-center justify-center text-sm text-text-secondary">
        Sin datos para mostrar.
      </div>
    );
  }
  return (
    <CommercialMapCanvas
      branches={layers.branches ? data.branches : []}
      vendors={layers.vendors ? data.vendors : []}
      clients={layers.clients ? data.clients : []}
      heatmap={layers.heatmap ? data.heatmap : []}
      showHeatmap={layers.heatmap}
      withoutLocation={data.summary.withoutLocation}
    />
  );
}

export function CommercialMapView() {
  const { setActiveModule } = useSidebarStore();
  const [layers, setLayers] = useState<MapLayersState>(DEFAULT_LAYERS);
  const [metric, setMetric] = useState<CommercialMapMetric>('revenue');
  const [period, setPeriod] = useState<CommercialMapPeriod>('30d');

  useEffect(() => {
    setActiveModule('commercial-map');
  }, [setActiveModule]);

  const query = useCommercialMapQuery(layers, metric, period);
  const data = query.data;
  const isInitialLoading = query.isPending && !data;
  const errorMessage =
    (query.error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
    'No se pudo cargar el mapa comercial';

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-4">
      <MapHeader />
      <MapKpiCards summary={data?.summary} isLoading={isInitialLoading} />
      <MapControls
        layers={layers}
        metric={metric}
        period={period}
        onLayersChange={setLayers}
        onMetricChange={setMetric}
        onPeriodChange={setPeriod}
      />
      {query.isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMessage}
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="relative min-h-[420px] overflow-hidden rounded-xl border border-border bg-surface">
          <MapContent data={data} layers={layers} isInitialLoading={isInitialLoading} />
          {query.isFetching && data && (
            <div className="absolute right-3 top-3 rounded-md border border-border bg-surface/90 px-2 py-1 text-xs text-text-secondary shadow-sm">
              Actualizando…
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
            {data?.summary.totalPoints ?? 0} puntos en el mapa
          </span>
          <span className="text-text-muted">
            Modo:{' '}
            {data?.summary.mode === 'aggregated'
              ? 'Agrupado por ciudad'
              : 'Agrupamiento (clusters)'}
          </span>
        </div>
        <span className="text-text-muted">Período: últimos {PERIOD_DAYS[period]} días</span>
      </div>
    </div>
  );
}

export default CommercialMapView;
