'use client';

import L from 'leaflet';
import { useCallback, useEffect, useRef } from 'react';

import 'leaflet/dist/leaflet.css';

const icon = L.divIcon({
  className: 'cm-location-picker-icon',
  html: `<svg width="24" height="24" viewBox="0 0 24 24" fill="#ef4444" xmlns="http://www.w3.org/2000/svg"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/><path d="M12 11.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z"/></svg>`,
  iconSize: [24, 24],
  iconAnchor: [12, 24],
});

interface LocationPickerMapProps {
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  onChange: (latitude: number, longitude: number) => void;
  disabled?: boolean;
  height?: string;
}

export function LocationPickerMap({
  latitude,
  longitude,
  onChange,
  disabled = false,
  height = '240px',
}: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const center: [number, number] =
    latitude != null && longitude != null && Number.isFinite(latitude) && Number.isFinite(longitude)
      ? [latitude, longitude]
      : [10.4806, -66.9036];

  const handleDragEnd = useCallback(
    (event: L.LeafletEvent) => {
      const marker = event.target as L.Marker;
      const latlng = marker.getLatLng();
      const lat = Number(latlng.lat.toFixed(6));
      const lng = Number(latlng.lng.toFixed(6));
      onChange(lat, lng);
    },
    [onChange],
  );

  const handleMapClick = useCallback(
    (event: L.LeafletMouseEvent) => {
      const lat = Number(event.latlng.lat.toFixed(6));
      const lng = Number(event.latlng.lng.toFixed(6));
      onChange(lat, lng);
    },
    [onChange],
  );

  // Initialize map on mount
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center,
      zoom: 14,
      scrollWheelZoom: !disabled,
      doubleClickZoom: !disabled,
      touchZoom: !disabled,
      dragging: !disabled,
    });

    L.tileLayer(
      `https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(import.meta.env.VITE_CARTO_API_KEY ?? '')}`,
      {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        maxZoom: 20,
      },
    ).addTo(map);

    const marker = L.marker(center, { icon, draggable: !disabled });
    marker.on('dragend', handleDragEnd);
    marker.addTo(map);

    map.on('click', handleMapClick);

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.off('click', handleMapClick);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Recenter map and marker when coordinates change externally
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || latitude == null || longitude == null) return;
    const current = marker.getLatLng();
    if (current.lat !== latitude || current.lng !== longitude) {
      marker.setLatLng([latitude, longitude]);
      map.setView([latitude, longitude], 14);
    }
  }, [latitude, longitude]);

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" style={{ height }} />
    </div>
  );
}

export type { LocationPickerMapProps };
