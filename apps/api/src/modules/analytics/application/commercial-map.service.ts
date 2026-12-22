import { Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import type {
  CommercialMapQueryDto,
  CommercialMapResponseDto,
  MapPointDto,
  HeatmapCellDto,
  CommercialMapMode,
  ZoneRankingItemDto,
  TopSalesFlowDto,
} from '../infrastructure/dto/commercial-map.dto';

const POINTS_THRESHOLD = 2500;
const DEFAULT_COVERAGE_RADIUS_METERS = 3000;

function coverageForNearbyClients(count: number): {
  label: 'Alta' | 'Media' | 'Baja' | 'N/D';
  radiusMeters: number;
} {
  if (count >= 100) return { label: 'Alta', radiusMeters: 5000 };
  if (count >= 20) return { label: 'Media', radiusMeters: 3500 };
  if (count > 0) return { label: 'Baja', radiusMeters: 2000 };
  return { label: 'N/D', radiusMeters: DEFAULT_COVERAGE_RADIUS_METERS };
}

function zoneKey(city?: string | null, state?: string | null): string {
  const c = (city ?? '').trim();
  const s = (state ?? '').trim();
  return `${c}|${s}`.toLowerCase();
}

function zoneLabel(city?: string | null, state?: string | null): string {
  const c = (city ?? '').trim();
  const s = (state ?? '').trim();
  if (c && s) return `${c} / ${s}`;
  return c || s || 'Sin zona';
}

function mapPoint(
  id: string,
  name: string,
  lat: number | null,
  lng: number | null,
  type: MapPointDto['type'],
  extra?: {
    precision?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    value?: number;
    warehousesCount?: number;
    nearbyClientsCount?: number;
    linkedVendorsCount?: number;
    coverageLabel?: 'Alta' | 'Media' | 'Baja' | 'N/D';
    coverageRadiusMeters?: number;
  },
): MapPointDto | null {
  if (lat == null || lng == null) return null;
  return {
    id,
    name,
    lat,
    lng,
    type,
    value: extra?.value ?? undefined,
    precision: extra?.precision ?? undefined,
    address: extra?.address ?? undefined,
    city: extra?.city ?? undefined,
    state: extra?.state ?? undefined,
    warehousesCount: extra?.warehousesCount,
    nearbyClientsCount: extra?.nearbyClientsCount,
    linkedVendorsCount: extra?.linkedVendorsCount,
    coverageLabel: extra?.coverageLabel,
    coverageRadiusMeters: extra?.coverageRadiusMeters,
  };
}

@Injectable()
export class CommercialMapService {
  constructor(private readonly prisma: PrismaService) {}

  async getCommercialMap(
    tenantId: string,
    dto: CommercialMapQueryDto,
  ): Promise<CommercialMapResponseDto> {
    const layers = dto.layers ? dto.layers.split(',').map((l) => l.trim()) : [];
    const mode: CommercialMapMode = dto.mode ?? 'clusters';
    const metric: CommercialMapQueryDto['metric'] = dto.metric ?? 'revenue';

    const includeBranches = layers.includes('branches');
    const includeVendors = layers.includes('vendors');
    const includeClients = layers.includes('clients');
    const includeHeatmap = layers.includes('heatmap');

    const activeFilter = { isActive: true };

    // ── Branches (vía Address) ──
    const branchRows = includeBranches
      ? await this.prisma.branch.findMany({
          where: { tenantId, ...activeFilter },
          select: {
            id: true,
            name: true,
            address: true,
            city: true,
            state: true,
            addressRef: {
              select: { latitude: true, longitude: true, geoPrecision: true },
            },
          },
          orderBy: { name: 'asc' },
        })
      : [];

    const branchPoints: MapPointDto[] = branchRows
      .map((b) => {
        const a = b.addressRef;
        return mapPoint(b.id, b.name, a?.latitude ?? null, a?.longitude ?? null, 'branch', {
          precision: a?.geoPrecision ?? null,
          address: b.address,
          city: b.city,
          state: b.state,
        });
      })
      .filter((p): p is MapPointDto => p !== null);

    // ── Vendors (vía Address) ──
    const vendorRows = includeVendors
      ? await this.prisma.vendor.findMany({
          where: { tenantId, ...activeFilter },
          select: {
            id: true,
            legalName: true,
            address: {
              select: {
                latitude: true,
                longitude: true,
                geoPrecision: true,
                addressLine: true,
                city: true,
                state: true,
              },
            },
          },
          orderBy: { legalName: 'asc' },
        })
      : [];

    const vendorPoints: MapPointDto[] = vendorRows
      .map((v) => {
        const a = v.address;
        return mapPoint(v.id, v.legalName, a?.latitude ?? null, a?.longitude ?? null, 'vendor', {
          precision: a?.geoPrecision ?? null,
          address: a?.addressLine ?? null,
          city: a?.city ?? null,
          state: a?.state ?? null,
        });
      })
      .filter((p): p is MapPointDto => p !== null);

    // ── Clients (vía Address) ──
    const clientRows = includeClients
      ? await this.prisma.client.findMany({
          where: { tenantId, ...activeFilter },
          select: {
            id: true,
            legalName: true,
            firstName: true,
            lastName: true,
            address: {
              select: {
                latitude: true,
                longitude: true,
                geoPrecision: true,
                addressLine: true,
                city: true,
                state: true,
              },
            },
          },
          orderBy: { legalName: 'asc' },
        })
      : [];

    const clientPoints: MapPointDto[] = clientRows
      .map((c) => {
        const a = c.address;
        const name = c.legalName || `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim();
        return mapPoint(c.id, name, a?.latitude ?? null, a?.longitude ?? null, 'client', {
          precision: a?.geoPrecision ?? null,
          address: a?.addressLine ?? null,
          city: a?.city ?? null,
          state: a?.state ?? null,
        });
      })
      .filter((p): p is MapPointDto => p !== null);

    // ── Ventas con coordenadas de cliente (para heatmap/ranking) ──
    // SalesInvoice no tiene deletedAt (no es soft-delete). Filtramos por fechas si se envían.
    // Se consultan siempre para calcular ranking/KPI; la capa heatmap solo se expone si se pidió.
    const salesWithClientCoords = await this.prisma.salesInvoice.findMany({
      where: {
        tenantId,
        client: {
          address: {
            latitude: { not: null },
            longitude: { not: null },
          },
        },
        ...(dto.from ? { createdAt: { gte: new Date(dto.from) } } : {}),
        ...(dto.to ? { createdAt: { lte: new Date(dto.to) } } : {}),
      },
      select: {
        id: true,
        total: true,
        client: {
          select: {
            address: {
              select: {
                latitude: true,
                longitude: true,
                city: true,
                state: true,
                cityId: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 5000,
    });

    // ── Enriquecimiento de sucursales (almacenes / clientes cercanos / cobertura) ──
    const branchIds = branchPoints.map((b) => b.id);
    const warehouseCounts = branchIds.length
      ? await this.prisma.warehouse.groupBy({
          by: ['branchId'],
          where: { tenantId, branchId: { in: branchIds }, isActive: true },
          _count: { _all: true },
        })
      : [];
    const warehouseCountByBranch = new Map<string, number>(
      warehouseCounts
        .filter((w) => w.branchId != null)
        .map((w) => [w.branchId as string, w._count._all]),
    );

    const nearbyClientsByZone = new Map<string, number>();
    for (const c of clientPoints) {
      const key = zoneKey(c.city, c.state);
      nearbyClientsByZone.set(key, (nearbyClientsByZone.get(key) ?? 0) + 1);
    }

    const enrichedBranchPoints = branchPoints.map((b) => {
      const nearby = nearbyClientsByZone.get(zoneKey(b.city, b.state)) ?? 0;
      const coverage = coverageForNearbyClients(nearby);
      return {
        ...b,
        warehousesCount: warehouseCountByBranch.get(b.id) ?? 0,
        nearbyClientsCount: nearby,
        // No hay relación directa sucursal-proveedor en el esquema; se omite para mostrar N/D.
        linkedVendorsCount: undefined,
        coverageLabel: coverage.label,
        coverageRadiusMeters: coverage.radiusMeters,
      };
    });

    // ── Modo clusters: puntos directos ──
    const allPoints: MapPointDto[] = [...enrichedBranchPoints, ...vendorPoints, ...clientPoints];

    // ── Heatmap / ranking por zona (ventas) ──
    const cityGroups = new Map<
      string,
      { lat: number; lng: number; count: number; value: number; city: string; state: string }
    >();
    const addGroup = (
      cityId: string | null,
      city: string | null | undefined,
      state: string | null | undefined,
      lat: number,
      lng: number,
      value: number,
    ) => {
      const key =
        cityId ?? `${(city ?? '').trim().toLowerCase()}|${(state ?? '').trim().toLowerCase()}`;
      const existing = cityGroups.get(key);
      if (existing) {
        existing.count += 1;
        existing.value += value;
        // mantener coords del primer punto (suficiente para visualización)
      } else {
        cityGroups.set(key, {
          lat,
          lng,
          count: 1,
          value,
          city: (city ?? '').trim(),
          state: (state ?? '').trim(),
        });
      }
    };

    // Base de zonas: ventas geolocalizadas (fuente principal de "flujo")
    for (const s of salesWithClientCoords) {
      const addr = s.client.address;
      if (!addr?.latitude || !addr?.longitude) continue;
      const value = metric === 'revenue' ? Number(s.total) : 1;
      addGroup(addr.cityId ?? null, addr.city, addr.state, addr.latitude, addr.longitude, value);
    }

    // Si no hay ventas en el período, usar clientes como fallback para mostrar concentración
    if (cityGroups.size === 0) {
      for (const c of clientPoints) {
        addGroup(null, c.city, c.state, c.lat, c.lng, 1);
      }
    }

    const heatmapAll: HeatmapCellDto[] = Array.from(cityGroups.entries()).map(([key, g]) => ({
      cityId: key.includes('|') ? undefined : key,
      city: g.city,
      state: g.state,
      lat: g.lat,
      lng: g.lng,
      count: g.count,
      value: g.value,
    }));

    const rankingSource = [...heatmapAll].sort((a, b) => b.value - a.value);
    const rankingTotal = rankingSource.reduce((acc, r) => acc + r.value, 0);
    const zoneRanking: ZoneRankingItemDto[] = rankingSource.slice(0, 3).map((r, idx) => ({
      rank: idx + 1,
      zoneLabel: zoneLabel(r.city, r.state),
      city: r.city || undefined,
      state: r.state || undefined,
      percent: rankingTotal > 0 ? Number(((r.value / rankingTotal) * 100).toFixed(1)) : 0,
      value: Number(r.value.toFixed(2)),
    }));

    const top = zoneRanking[0];
    const topSalesFlow: TopSalesFlowDto | null = top
      ? {
          zoneLabel: top.zoneLabel,
          city: top.city,
          state: top.state,
          value: top.value,
          percent: top.percent,
        }
      : null;

    // ── Conteo de sin ubicación ──
    const addressesWithoutLocation = await this.prisma.address.count({
      where: { tenantId, latitude: null, longitude: null },
    });

    // PartnerAddress no tiene tenantId; se filtra a través de Partner
    const partnerAddressesWithoutLocation = await this.prisma.partnerAddress.count({
      where: {
        partner: { tenantId },
        latitude: null,
        longitude: null,
      },
    });

    const withoutLocation = addressesWithoutLocation + partnerAddressesWithoutLocation;

    const clientsWithoutLocation = Math.max(0, clientRows.length - clientPoints.length);

    // ── Si hay demasiados clientes con coordenadas, forzar aggregated ──
    const forceAggregated =
      mode === 'clusters' && includeClients && clientPoints.length > POINTS_THRESHOLD;

    const heatmap = includeHeatmap || mode === 'aggregated' || forceAggregated ? heatmapAll : [];

    return {
      branches: enrichedBranchPoints,
      vendors: vendorPoints,
      clients: forceAggregated ? [] : clientPoints,
      heatmap,
      zoneRanking,
      summary: {
        totalPoints: allPoints.length,
        mode: forceAggregated ? 'aggregated' : mode,
        withoutLocation,
        branchesCount: enrichedBranchPoints.length,
        vendorsCount: vendorPoints.length,
        clientsGeoCount: clientPoints.length,
        clientsWithoutLocation,
        topSalesFlow,
      },
    };
  }
}
