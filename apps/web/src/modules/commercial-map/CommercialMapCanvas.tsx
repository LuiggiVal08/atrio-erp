'use client';

import L from 'leaflet';
import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { Circle, MapContainer, Marker, Popup, useMap } from 'react-leaflet';
import { useNavigate } from 'react-router-dom';

import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import 'leaflet.markercluster';
import 'leaflet.heat';

import type { HeatmapCell, MapPoint } from './types';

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

function getBaseFromDom(): 'dark' | 'light' {
  const attr = document.documentElement.getAttribute('data-base');
  return attr === 'dark' ? 'dark' : 'light';
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

const numberFormatter = new Intl.NumberFormat('es-VE');

function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

// ── Tile layer base que reacciona al tema ──
function ThemedTileLayer({ base }: { base: 'dark' | 'light' }) {
  const map = useMap();
  const layerRef = useRef<L.TileLayer | null>(null);

  useEffect(() => {
    const url = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    const attribution =
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

    if (layerRef.current) {
      map.removeLayer(layerRef.current);
    }
    const layer = L.tileLayer(url, { attribution, maxZoom: 19, detectRetina: true });
    map.addLayer(layer);
    layerRef.current = layer;

    const tilePane = map.getPanes().tilePane as HTMLElement | undefined;
    if (tilePane) {
      tilePane.style.filter =
        base === 'dark' ? 'invert(0.9) hue-rotate(180deg) brightness(0.95) contrast(0.9)' : '';
      tilePane.style.transition = 'filter 180ms ease';
    }

    return () => {
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
      const pane = map.getPanes().tilePane as HTMLElement | undefined;
      if (pane) pane.style.filter = '';
    };
  }, [map, base]);

  return null;
}

type ClusterKind = 'vendor' | 'client';

function MarkerClusterLayer({ points, kind }: { points: MapPoint[]; kind: ClusterKind }) {
  const map = useMap();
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
    const typeLabel = kind === 'vendor' ? 'Proveedor' : 'Cliente';

    points.forEach((p) => {
      const marker = L.marker([p.lat, p.lng], {
        title: p.name,
        alt: p.name,
        icon,
        riseOnHover: true,
      });
      marker.bindPopup(
        `<div style="min-width:180px"><div style="font-weight:600;margin-bottom:2px">${escapeHtml(p.name)}</div><div style="font-size:12px;color:#6b7280">${typeLabel}</div>${p.address ? `<div style="font-size:12px;margin-top:4px;color:#6b7280">${escapeHtml(p.address)}</div>` : ''}</div>`,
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
  }, [map, points, kind]);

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
  const fittedRef = useRef(false);

  useEffect(() => {
    if (fittedRef.current || points.length === 0) return;
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], 11);
      fittedRef.current = true;
      return;
    }
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(bounds.pad(0.2), { maxZoom: 12 });
    fittedRef.current = true;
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
}

export function CommercialMapCanvas({
  branches,
  vendors,
  clients,
  heatmap,
  showHeatmap,
  withoutLocation,
}: CommercialMapCanvasProps) {
  const navigate = useNavigate();
  const base = getBaseFromDom();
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

          {branches.map((branch) =>
            branch.coverageLabel && branch.coverageLabel !== 'N/D' ? (
              <Circle
                key={`radius-${branch.id}`}
                center={[branch.lat, branch.lng]}
                radius={branch.coverageRadiusMeters ?? 3000}
                pathOptions={{
                  color: '#10b981',
                  fillColor: '#10b981',
                  fillOpacity: 0.08,
                  weight: 1,
                }}
              />
            ) : null,
          )}

          {branches.map((branch) => (
            <Marker key={branch.id} position={[branch.lat, branch.lng]} icon={BRANCH_ICON}>
              <Popup>
                <div className="min-w-[220px] space-y-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{branch.name}</div>
                    <div className="text-xs text-slate-500">Sucursal</div>
                  </div>
                  <div className="space-y-1 text-xs text-slate-700">
                    <div>{branch.warehousesCount ?? 0} Almacenes</div>
                    <div>{branch.nearbyClientsCount ?? 0} Clientes cercanos</div>
                    <div>Proveedores vinculados: {branch.linkedVendorsCount ?? 'N/D'}</div>
                    <div>Cobertura: {branch.coverageLabel ?? 'N/D'}</div>
                  </div>
                  <button
                    type="button"
                    className="w-full rounded-md bg-emerald-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                    onClick={() => {
                      navigate(`/inventory/branches/${branch.id}`);
                    }}
                  >
                    Ver detalles de Sucursal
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
          ⚠️ {withoutLocation} registro(s) sin ubicación geográfica definida.
        </div>
      )}
    </div>
  );
}
