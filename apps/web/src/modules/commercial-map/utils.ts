import type { CommercialMapMetric, CommercialMapPeriod, MapLayersState } from './types';

export const DEFAULT_LAYERS: MapLayersState = {
  branches: true,
  vendors: true,
  clients: true,
  heatmap: true,
};

const ALL_LAYERS_PARAM = 'branches,vendors,clients,heatmap';

export function periodToRange(
  period: CommercialMapPeriod,
  now: Date = new Date(),
): { from: string; to: string } {
  const to = new Date(now);
  if (period === 'year') {
    const from = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    return { from: from.toISOString(), to: to.toISOString() };
  }
  const days = period === '30d' ? 30 : period === '90d' ? 90 : 365;
  const from = new Date(now);
  from.setDate(from.getDate() - days);
  return { from: from.toISOString(), to: to.toISOString() };
}

export function layersToParam(layers: MapLayersState): string {
  const selected = (Object.keys(layers) as Array<keyof MapLayersState>).filter(
    (key) => layers[key],
  );
  return selected.length > 0 ? selected.join(',') : ALL_LAYERS_PARAM;
}

export function buildCommercialMapParams(
  layers: MapLayersState,
  metric: CommercialMapMetric,
  period: CommercialMapPeriod,
  options?: { branchId?: string; radiusKm?: number; now?: Date },
): Record<string, string | number | undefined> {
  const { from, to } = periodToRange(period, options?.now);
  const params: Record<string, string | number | undefined> = {
    layers: layersToParam(layers),
    metric,
    from,
    to,
    mode: 'clusters',
    radiusKm: options?.radiusKm ?? 5,
  };
  const branchId = options?.branchId?.trim();
  if (branchId) params.branchId = branchId;
  return params;
}

export function cartoTileUrl(base: 'dark' | 'light', apiKey?: string): string {
  const style = base === 'dark' ? 'dark_all' : 'light_all';
  const url = `https://basemaps.cartocdn.com/rastertiles/${style}/{z}/{x}/{y}{r}.png`;
  const key = apiKey?.trim();
  return key ? `${url}?key=${encodeURIComponent(key)}` : url;
}

export function mapBaseFromDom(): 'dark' | 'light' {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.getAttribute('data-base') === 'dark' ? 'dark' : 'light';
}

export function filterGeolocated<T extends { lat: number; lng: number }>(
  items: ReadonlyArray<T | null | undefined> | null | undefined,
): T[] {
  if (!Array.isArray(items)) return [];
  return items.filter(
    (item): item is T => item != null && Number.isFinite(item.lat) && Number.isFinite(item.lng),
  );
}
