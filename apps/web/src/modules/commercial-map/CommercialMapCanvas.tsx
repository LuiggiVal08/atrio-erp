'use client';

import L from 'leaflet';
import { useEffect, useRef, type CSSProperties } from 'react';
import { MapContainer, useMap } from 'react-leaflet';

import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import 'leaflet.markercluster';
import 'leaflet.heat';

declare module 'leaflet' {
  function markerClusterGroup(options?: any): L.LayerGroup;
  function heatLayer(latlngs: Array<[number, number, number]>, options?: any): L.Layer;
}

const DEFAULT_ICON_URL =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="%233b82f6" d="M12 2C7.58 2 4 5.58 4 10s3.58 8 8 8 8-3.58 8-8-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6s2.69-6 6-6 6 2.69 6 6-2.69 6-6 6zm0-12c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4z"/></svg>';
const SHADOW_URL =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="%2394a3b8" d="M12 2c-4.41 0-8 3.58-8 8s3.58 8 8 8 8-3.58 8-8-3.58-8-8-8z"/></svg>';

L.Icon.Default.mergeOptions({
  iconRetinaUrl: DEFAULT_ICON_URL,
  iconUrl: DEFAULT_ICON_URL,
  shadowUrl: SHADOW_URL,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function getBaseFromDom(): 'dark' | 'light' {
  const attr = document.documentElement.getAttribute('data-base');
  return attr === 'dark' ? 'dark' : 'light';
}

// ── Tile layer base que reacciona al tema ──
function ThemedTileLayer({ base }: { base: 'dark' | 'light' }) {
  const map = useMap();
  const layerRef = useRef<L.TileLayer | null>(null);

  useEffect(() => {
    const url =
      base === 'dark'
        ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
        : 'https://{s}.basemaps.cartocdn.com/positron/{z}/{x}/{y}{r}.png';
    const attribution =
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

    if (layerRef.current) {
      map.removeLayer(layerRef.current);
    }
    const layer = L.tileLayer(url, { attribution, maxZoom: 19, detectRetina: true });
    map.addLayer(layer);
    layerRef.current = layer;

    return () => {
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
    };
  }, [map, base]);

  return null;
}

// ── Clustering imperativo (leaflet.markercluster) ──
function MarkerClusterLayer({ points }: { points: MapPoint[] }) {
  const map = useMap();
  const groupRef = useRef<L.LayerGroup | null>(null);
  const didFit = useRef(false);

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

    points.forEach((p) => {
      const marker = L.marker([p.lat, p.lng], {
        title: p.name,
        alt: p.name,
        riseOnHover: true,
      });
      marker.bindPopup(
        `<b>${escapeHtml(p.name)}</b><br/><span style="font-size:0.85rem;color:#6b7280">${escapeHtml(p.type)}</span>`,
      );
      group.addLayer(marker);
    });

    map.addLayer(group);
    groupRef.current = group;

    // Recenter inicial al primer punto
    if (!didFit.current && points.length > 0) {
      const first = points[0];
      map.flyTo([first.lat, first.lng], 10);
      didFit.current = true;
    }

    return () => {
      if (groupRef.current) {
        map.removeLayer(groupRef.current);
        groupRef.current = null;
      }
    };
  }, [map, points]);

  return null;
}

// ── Heatmap imperativo (leaflet.heat) ──
function HeatmapLayer({ cells }: { cells: HeatmapCell[] }) {
  const map = useMap();
  const layerRef = useRef<L.Layer | null>(null);

  useEffect(() => {
    if (!map) return;
    if (typeof L.heatLayer !== 'function') return;

    if (layerRef.current) {
      map.removeLayer(layerRef.current);
      layerRef.current = null;
    }

    const latlngs: [number, number, number][] = cells.map(
      (c) => [c.lat, c.lng, c.value] as [number, number, number],
    );
    const layer = L.heatLayer(latlngs, {
      radius: 25,
      blur: 15,
      maxZoom: 17,
      minOpacity: 0.3,
    });

    map.addLayer(layer);
    layerRef.current = layer;

    return () => {
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
    };
  }, [map, cells]);

  return null;
}

export interface MapPoint {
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

export interface HeatmapCell {
  cityId?: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  count: number;
  value: number;
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

export interface CommercialMapCanvasProps {
  branches: MapPoint[];
  vendors: MapPoint[];
  clients: MapPoint[];
  heatmap: HeatmapCell[];
  withoutLocation: number;
}

export function CommercialMapCanvas({
  branches,
  vendors,
  clients,
  heatmap,
  withoutLocation,
}: CommercialMapCanvasProps) {
  const base = getBaseFromDom();
  const allPoints = [...branches, ...vendors, ...clients];

  const containerStyle: CSSProperties = { height: '100%', width: '100%' };

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex h-full w-full" style={containerStyle}>
        <MapContainer
          center={[10.4806, -66.9036]}
          zoom={6}
          style={{ height: '100%', width: '100%' }}
          scrollWheelZoom={true}
        >
          <ThemedTileLayer base={base} />
          <MarkerClusterLayer points={allPoints} />
          <HeatmapLayer cells={heatmap} />
        </MapContainer>
      </div>
      {withoutLocation > 0 && (
        <div className="px-4 py-2 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800 flex items-center gap-2">
          <span>⚠️</span>
          <span>{withoutLocation} registro(s) sin ubicación geográfica definida.</span>
        </div>
      )}
    </div>
  );
}
