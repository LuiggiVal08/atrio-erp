import { Suspense, useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';

import { useSidebarStore } from '@/core/store/sidebar-store';
import api from '@/shared/lib/api/client';
import { lazyWithRetry } from '@/shared/lib/lazy-with-retry';

const CommercialMapCanvas = lazyWithRetry(() =>
  import('./CommercialMapCanvas').then((m) => ({ default: m.CommercialMapCanvas })),
);

interface CommercialMapPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  type: 'branch' | 'vendor' | 'client';
  value?: number;
  precision?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
}

interface CommercialMapHeatmapCell {
  cityId?: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  count: number;
  value: number;
}

interface CommercialMapResponse {
  branches: CommercialMapPoint[];
  vendors: CommercialMapPoint[];
  clients: CommercialMapPoint[];
  heatmap: CommercialMapHeatmapCell[];
  summary: {
    totalPoints: number;
    mode: string;
    withoutLocation: number;
  };
}

export function CommercialMapView() {
  const { setActiveModule } = useSidebarStore();
  const [data, setData] = useState<CommercialMapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { layer } = useParams<{ layer?: string }>();

  useEffect(() => {
    setActiveModule('commercial-map');
    let cancelled = false;

    api
      .get<CommercialMapResponse>('/analytics/commercial-map', {
        params: { layers: layer ?? 'branches,vendors,clients,heatmap', mode: 'clusters' },
      })
      .then((res: { data: CommercialMapResponse }) => {
        if (!cancelled) {
          setData(res.data);
          setLoading(false);
        }
      })
      .catch((err: { response?: { data?: { message?: string } } }) => {
        if (!cancelled) {
          setError(err?.response?.data?.message || 'No se pudo cargar el mapa comercial');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [layer, setActiveModule]);

  if (loading)
    return (
      <div className="flex h-full items-center justify-center text-text-secondary">
        Cargando mapa comercial…
      </div>
    );
  if (error)
    return (
      <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm">
        {error}
      </div>
    );
  if (!data) return <Navigate to="/" replace />;

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-full w-full flex-1 relative">
        <Suspense
          fallback={
            <div className="absolute inset-0 flex items-center justify-center text-text-secondary">
              Cargando capas del mapa…
            </div>
          }
        >
          <CommercialMapCanvas
            branches={data.branches}
            vendors={data.vendors}
            clients={data.clients}
            heatmap={data.heatmap}
            withoutLocation={data.summary.withoutLocation}
          />
        </Suspense>
      </div>
      <div className="px-4 py-3 bg-surface border-t border-border text-sm text-text-secondary flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="font-medium text-text-primary">
            {data.summary.totalPoints} puntos en el mapa
          </span>
          <span className="text-text-muted">
            Modo:{' '}
            {data.summary.mode === 'aggregated' ? 'Agrupado por ciudad' : 'Agrupamiento (clusters)'}
          </span>
        </div>
      </div>
    </div>
  );
}

export default CommercialMapView;
