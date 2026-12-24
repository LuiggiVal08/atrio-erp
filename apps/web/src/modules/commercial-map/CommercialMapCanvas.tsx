'use client';

import L from 'leaflet';
import { useEffect, useMemo, useRef, useSyncExternalStore, type CSSProperties } from 'react';
import { Circle, MapContainer, Marker, Popup, useMap } from 'react-leaflet';
import { useNavigate } from 'react-router-dom';

import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import 'leaflet.markercluster';
import 'leaflet.heat';

import { useTranslation } from '@/shared/hooks/useTranslation';

import type { HeatmapCell, MapPoint } from './types';
import { cartoTileUrl, mapBaseFromDom } from './utils';

declare module 'leaflet' {
  function markerClusterGroup(options?: any): L.LayerGroup;
  function heatLayer(latlngs: Array<[number, number, number]>, options?: any): L.Layer;
}

function makeIcon(color: string, size = 12): L.DivIcon {
  const html = `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:2px solid white;box-shadow:0 0 0 1px rgba(0,0,0,.25)"></span>`;
  return L.divIcon({
    className: 'cm-point-icon',
    html,
    iconSize: [size + 4, size + 4],
    iconAnchor: [(size + 4) / 2, (size + 4) / 2],
    popupAnchor: [0, -8],
  });
}

const BRANCH_ICON = makeIcon('#10b981', 14);
const VENDOR_ICON = makeIcon('#0ea5e9', 11);
const CLIENT_ICON = makeIcon('#8b5cf6', 9);

function subscribeTheme(callback: () => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-base'],
  });
  return () => observer.disconnect();
}

function useThemeBase(): 'dark' | 'light' {
  return useSyncExternalStore(subscribeTheme, mapBaseFromDom, () => 'dark' as const);
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

const numberFormatter = new Intl.NumberFormat('es-VE');
const moneyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

function formatMoney(value: number): string {
  return moneyFormatter.format(value);
}

function ThemedTileLayer({ base }: { base: 'dark' | 'light' }) {
  const map = useMap();

  useEffect(() => {
    const layer = L.tileLayer(cartoTileUrl(base, import.meta.env.VITE_CARTO_API_KEY), {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
      maxZoom: 20,
      detectRetina: true,
    });
    layer.addTo(map);
    return () => {
      map.removeLayer(layer);
    };
  }, [map, base]);

  return null;
}

type ClusterKind = 'vendor' | 'client';

function MarkerClusterLayer({ points, kind }: { points: MapPoint[]; kind: ClusterKind }) {
  const map = useMap();
  const { t } = useTranslation();
  const groupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!map) return;
    if (typeof L.markerClusterGroup !== 'function') return;

    if (groupRef.current) {
      map.removeLayer(groupRef.current);
      groupRef.current = null;
    }

    const group = L.markerClusterGroup({
      showCoverageOnHover: false,
      zoomToBoundsOnClick: true,
      spiderfyOnMaxZoom: false,
      removeOutsideVisibleBounds: true,
    });

    const icon = kind === 'vendor' ? VENDOR_ICON : CLIENT_ICON;
    const typeLabel =
      kind === 'vendor'
        ? t('commercialMap.canvas.vendorLabel')
        : t('commercialMap.canvas.clientLabel');

    points.forEach((p) => {
      const marker = L.marker([p.lat, p.lng], {
        title: p.name,
        alt: p.name,
        icon,
        riseOnHover: true,
      });
      const addressLine = p.address
        ? `<div style="font-size:12px;margin-top:4px;color:#6b7280">${escapeHtml(p.address)}</div>`
        : '';
      const revenueLine =
        kind === 'client' && p.value != null
          ? `<div style="font-size:12px;margin-top:4px;color:#6b7280">${escapeHtml(
              t('commercialMap.canvas.clientRevenue', { value: formatMoney(p.value) }),
            )}</div>`
          : '';
      marker.bindPopup(
        `<div style="min-width:180px"><div style="font-weight:600;margin-bottom:2px">${escapeHtml(
          p.name,
        )}</div><div style="font-size:12px;color:#6b7280">${escapeHtml(typeLabel)}</div>${addressLine}${revenueLine}</div>`,
      );
      group.addLayer(marker);
    });

    map.addLayer(group);
    groupRef.current = group;

    return () => {
      if (groupRef.current) {
        map.removeLayer(groupRef.current);
        groupRef.current = null;
      }
    };
  }, [map, points, kind, t]);

  return null;
}

function HeatmapLayer({ cells, visible }: { cells: HeatmapCell[]; visible: boolean }) {
  const map = useMap();
  const layerRef = useRef<L.Layer | null>(null);

  useEffect(() => {
    if (!map) return;
    if (typeof L.heatLayer !== 'function') return;

    if (layerRef.current) {
      map.removeLayer(layerRef.current);
      layerRef.current = null;
    }
    if (!visible || cells.length === 0) return;

    const max = Math.max(...cells.map((c) => c.value || c.count || 0), 1);
    const latlngs: [number, number, number][] = cells.map((c) => [
      c.lat,
      c.lng,
      Math.max(0.2, (c.value || c.count || 0) / max),
    ]);
    const layer = L.heatLayer(latlngs, {
      radius: 28,
      blur: 18,
      maxZoom: 17,
      minOpacity: 0.35,
    });

    map.addLayer(layer);
    layerRef.current = layer;

    return () => {
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
    };
  }, [map, cells, visible]);

  return null;
}

function HeatValueLabels({ cells, visible }: { cells: HeatmapCell[]; visible: boolean }) {
  const map = useMap();
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!map) return;
    if (layerRef.current) {
      map.removeLayer(layerRef.current);
      layerRef.current = null;
    }
    if (!visible || cells.length === 0) return;

    const group = L.layerGroup();
    const top = [...cells].sort((a, b) => (b.count || b.value) - (a.count || a.value)).slice(0, 12);

    for (const cell of top) {
      const label = formatNumber(cell.count || Math.round(cell.value));
      const icon = L.divIcon({
        className: 'cm-heat-label',
        html: `<div style="display:inline-flex;align-items:center;justify-content:center;min-width:28px;padding:2px 6px;border-radius:9999px;background:rgba(255,255,255,.92);color:#111827;border:1px solid rgba(0,0,0,.12);font-size:11px;font-weight:700;box-shadow:0 1px 2px rgba(0,0,0,.2);white-space:nowrap;">${escapeHtml(label)}</div>`,
        iconSize: [30, 20],
        iconAnchor: [15, 10],
      });
      group.addLayer(L.marker([cell.lat, cell.lng], { icon, interactive: false }));
    }

    group.addTo(map);
    layerRef.current = group;
    return () => {
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
    };
  }, [map, cells, visible]);

  return null;
}

function FitBounds({ points }: { points: MapPoint[] }) {
  const map = useMap();
  const lastKeyRef = useRef('');

  useEffect(() => {
    const key = points.map((p) => `${p.id}:${p.lat}:${p.lng}`).join('|');
    if (!key || key === lastKeyRef.current) return;
    lastKeyRef.current = key;
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], 11);
      return;
    }
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(bounds.pad(0.2), { maxZoom: 12 });
  }, [map, points]);

  return null;
}

export interface CommercialMapCanvasProps {
  branches: MapPoint[];
  vendors: MapPoint[];
  clients: MapPoint[];
  heatmap: HeatmapCell[];
  showHeatmap: boolean;
  withoutLocation: number;
  radiusKm: number;
}

export function CommercialMapCanvas({
  branches,
  vendors,
  clients,
  heatmap,
  showHeatmap,
  withoutLocation,
  radiusKm,
}: CommercialMapCanvasProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const base = useThemeBase();
  const allPoints = useMemo(
    () => [...branches, ...vendors, ...clients],
    [branches, vendors, clients],
  );
  const containerStyle: CSSProperties = { height: '100%', width: '100%' };

  return (
    <div className="flex h-full w-full flex-col">
      <div className="relative min-h-[420px] flex-1" style={containerStyle}>
        <MapContainer
          center={[10.4806, -66.9036]}
          zoom={6}
          style={{ height: '100%', width: '100%' }}
          scrollWheelZoom={true}
        >
          <ThemedTileLayer base={base} />
          <FitBounds points={allPoints} />

          {branches.map((branch) => (
            <Circle
              key={`radius-${branch.id}`}
              center={[branch.lat, branch.lng]}
              radius={branch.coverageRadiusMeters ?? radiusKm * 1000}
              pathOptions={{
                color: '#10b981',
                fillColor: '#10b981',
                fillOpacity: 0.08,
                weight: 1,
              }}
            />
          ))}

          {branches.map((branch) => (
            <Marker key={branch.id} position={[branch.lat, branch.lng]} icon={BRANCH_ICON}>
              <Popup>
                <div className="min-w-[220px] space-y-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{branch.name}</div>
                    <div className="text-xs text-slate-500">
                      {t('commercialMap.canvas.branchLabel')}
                    </div>
                  </div>
                  <div className="space-y-1 text-xs text-slate-700">
                    {branch.code && (
                      <div>{t('commercialMap.canvas.branchCode', { code: branch.code })}</div>
                    )}
                    {branch.managerName && (
                      <div>
                        {t('commercialMap.canvas.branchManager', { name: branch.managerName })}
                      </div>
                    )}
                    <div>
                      {t('commercialMap.canvas.warehousesCount', {
                        count: branch.warehousesCount ?? 0,
                      })}
                    </div>
                    <div>
                      {t('commercialMap.canvas.nearbyClients', {
                        count: branch.nearbyClientsCount ?? 0,
                      })}
                    </div>
                    <div>
                      {t('commercialMap.canvas.linkedVendors', {
                        value: branch.linkedVendorsCount ?? t('commercialMap.canvas.noDataValue'),
                      })}
                    </div>
                    <div>
                      {t('commercialMap.canvas.coverage', {
                        value: branch.coverageLabel ?? t('commercialMap.canvas.noDataValue'),
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="w-full rounded-md bg-emerald-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                    onClick={() => {
                      navigate(`/inventory/branches/${branch.id}`);
                    }}
                  >
                    {t('commercialMap.canvas.viewBranchDetails')}
                  </button>
                </div>
              </Popup>
            </Marker>
          ))}

          <MarkerClusterLayer points={vendors} kind="vendor" />
          <MarkerClusterLayer points={clients} kind="client" />
          <HeatmapLayer cells={heatmap} visible={showHeatmap} />
          <HeatValueLabels cells={heatmap} visible={showHeatmap} />
        </MapContainer>
      </div>

      {withoutLocation > 0 && (
        <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          ⚠️ {t('commercialMap.canvas.noLocationWarning', { count: withoutLocation })}
        </div>
      )}
    </div>
  );
}
