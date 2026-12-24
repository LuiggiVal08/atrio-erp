import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { t } from '@/i18n/i18n';
import { MapControls } from '@/modules/commercial-map/components/MapControls';
import { MapKpiCards } from '@/modules/commercial-map/components/MapKpiCards';
import {
  buildCommercialMapParams,
  cartoTileUrl,
  filterGeolocated,
  periodToRange,
} from '@/modules/commercial-map/utils';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('commercial-map i18n', () => {
  it('interpolates parameters in Spanish and English', () => {
    expect(t('commercialMap.footer.points', 'es', { count: 5 })).toBe('5 puntos en el mapa');
    expect(t('commercialMap.footer.points', 'en', { count: 5 })).toBe('5 points on the map');
    expect(t('commercialMap.kpi.clientsGeoPercent', 'es', { percent: 75.5 })).toBe(
      '75.5% geolocalizados',
    );
    expect(t('commercialMap.kpi.vendorsActive', 'es', { count: 3 })).toBe('3 activos en el mapa');
  });
});

describe('commercial-map utils', () => {
  const now = new Date(2026, 5, 15, 12, 0, 0);

  it('computes 30d, 90d, 365d and year ranges', () => {
    const d30 = periodToRange('30d', now);
    expect(new Date(d30.to).getTime()).toBe(now.getTime());
    expect(new Date(d30.from).getTime()).toBe(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const year = periodToRange('year', now);
    expect(year.from).toBe(new Date(2026, 0, 1).toISOString());
    expect(year.to).toBe(now.toISOString());
  });

  it('builds params with layers, branchId and radiusKm', () => {
    const params = buildCommercialMapParams(
      { branches: true, vendors: true, clients: false, heatmap: true },
      'clients',
      '90d',
      { branchId: 'b1', radiusKm: 12, now },
    );
    expect(params.layers).toBe('branches,vendors,heatmap');
    expect(params.metric).toBe('clients');
    expect(params.mode).toBe('clusters');
    expect(params.branchId).toBe('b1');
    expect(params.radiusKm).toBe(12);
  });

  it('falls back to all layers and omits empty branchId', () => {
    const params = buildCommercialMapParams(
      { branches: false, vendors: false, clients: false, heatmap: false },
      'revenue',
      '30d',
      { branchId: '  ', now },
    );
    expect(params.layers).toBe('branches,vendors,clients,heatmap');
    expect(params.branchId).toBeUndefined();
    expect(params.radiusKm).toBe(5);
  });

  it('returns CartoDB raster URLs with style and optional API key', () => {
    expect(cartoTileUrl('dark', '')).toBe(
      'https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png',
    );
    expect(cartoTileUrl('light', '')).toBe(
      'https://basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}{r}.png',
    );
    expect(cartoTileUrl('dark', 'my key+1')).toBe(
      'https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=my%20key%2B1',
    );
  });

  it('drops null and non-finite coordinates before rendering the map', () => {
    const valid = {
      id: 'b1',
      name: 'Sede Centro',
      lat: 10.48,
      lng: -66.9,
      type: 'branch' as const,
    };
    const points = filterGeolocated([
      valid,
      null,
      undefined,
      { ...valid, id: 'b2', lat: Number.NaN },
      { ...valid, id: 'b3', lng: Number.POSITIVE_INFINITY },
    ]);
    expect(points).toEqual([valid]);
    expect(filterGeolocated(null)).toEqual([]);
  });
});

describe('MapControls', () => {
  it('renders translated controls and notifies changes', () => {
    const onMetricChange = vi.fn();
    const onPeriodChange = vi.fn();
    const onBranchChange = vi.fn();
    const onRadiusChange = vi.fn();
    const onLayersChange = vi.fn();

    render(
      <MapControls
        layers={{ branches: true, vendors: true, clients: true, heatmap: true }}
        metric="revenue"
        period="30d"
        branches={[{ id: 'b1', name: 'Sede Centro', code: 'S1' }]}
        branchId=""
        radiusKm={5}
        onLayersChange={onLayersChange}
        onMetricChange={onMetricChange}
        onPeriodChange={onPeriodChange}
        onBranchChange={onBranchChange}
        onRadiusChange={onRadiusChange}
      />,
    );

    expect(screen.getByText('Capas')).toBeTruthy();
    expect(screen.getByLabelText('Ver por')).toBeTruthy();
    expect(screen.getByLabelText('Período')).toBeTruthy();
    expect(screen.getByLabelText('Sucursal')).toBeTruthy();
    expect(screen.getByLabelText('Radio')).toBeTruthy();
    expect(screen.getByText('Todas las sucursales')).toBeTruthy();
    expect(screen.getByText('Sede Centro (S1)')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Ver por'), { target: { value: 'clients' } });
    expect(onMetricChange).toHaveBeenCalledWith('clients');

    fireEvent.change(screen.getByLabelText('Período'), { target: { value: 'year' } });
    expect(onPeriodChange).toHaveBeenCalledWith('year');

    fireEvent.change(screen.getByLabelText('Sucursal'), { target: { value: 'b1' } });
    expect(onBranchChange).toHaveBeenCalledWith('b1');

    fireEvent.change(screen.getByLabelText('Radio'), { target: { value: '12' } });
    expect(onRadiusChange).toHaveBeenCalledWith(12);
  });
});

describe('MapKpiCards', () => {
  it('renders translated KPIs including geolocated client percentage', () => {
    render(
      <MapKpiCards
        summary={{
          totalPoints: 5,
          mode: 'clusters',
          withoutLocation: 2,
          branchesCount: 1,
          vendorsCount: 2,
          clientsGeoCount: 3,
          clientsWithoutLocation: 1,
          radiusKm: 5,
          topSalesFlow: {
            zoneLabel: 'Caracas / DC',
            value: 150,
            percent: 100,
          },
        }}
      />,
    );

    expect(screen.getByText('Sucursales')).toBeTruthy();
    expect(screen.getByText('Proveedores')).toBeTruthy();
    expect(screen.getByText('Clientes Geolocalizados')).toBeTruthy();
    expect(screen.getByText('75.0% geolocalizados · 1 sin ubicación')).toBeTruthy();
    expect(screen.getByText('Mayor Flujo de Ventas')).toBeTruthy();
    expect(screen.getByText('Caracas / DC')).toBeTruthy();
  });
});
