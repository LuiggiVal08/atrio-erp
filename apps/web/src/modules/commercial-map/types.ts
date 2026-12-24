export type CommercialMapMetric = 'revenue' | 'orders' | 'clients';
export type CommercialMapMode = 'clusters' | 'aggregated';
export type CommercialMapPeriod = '30d' | '90d' | '365d' | 'year';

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
  code?: string;
  managerName?: string;
  warehousesCount?: number;
  nearbyClientsCount?: number;
  linkedVendorsCount?: number;
  coverageLabel?: 'Alta' | 'Media' | 'Baja' | 'N/D';
  coverageRadiusMeters?: number;
}

export interface HeatmapCell {
  cityId?: string;
  city?: string;
  state?: string;
  lat: number;
  lng: number;
  count: number;
  value: number;
}

export interface ZoneRankingItem {
  rank: number;
  zoneLabel: string;
  city?: string;
  state?: string;
  percent: number;
  value: number;
}

export interface TopSalesFlow {
  zoneLabel: string;
  city?: string;
  state?: string;
  value: number;
  percent: number;
}

export interface CommercialMapResponse {
  branches: MapPoint[];
  vendors: MapPoint[];
  clients: MapPoint[];
  heatmap: HeatmapCell[];
  zoneRanking: ZoneRankingItem[];
  summary: {
    totalPoints: number;
    mode: CommercialMapMode;
    withoutLocation: number;
    branchesCount: number;
    vendorsCount: number;
    clientsGeoCount: number;
    clientsWithoutLocation: number;
    topSalesFlow: TopSalesFlow | null;
    radiusKm: number;
  };
}

export interface MapLayersState {
  branches: boolean;
  vendors: boolean;
  clients: boolean;
  heatmap: boolean;
}
