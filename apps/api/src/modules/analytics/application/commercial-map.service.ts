import { Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import type {
  CommercialMapQueryDto,
  CommercialMapResponseDto,
  MapPointDto,
  HeatmapCellDto,
  CommercialMapMode,
} from '../infrastructure/dto/commercial-map.dto';

const POINTS_THRESHOLD = 2500;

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
        return mapPoint(
          b.id,
          b.name,
          a?.latitude ?? null,
          a?.longitude ?? null,
          'branch',
          {
            precision: a?.geoPrecision ?? null,
            address: b.address,
            city: b.city,
            state: b.state,
          },
        );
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
              select: { latitude: true, longitude: true, geoPrecision: true, addressLine: true },
            },
          },
          orderBy: { legalName: 'asc' },
        })
      : [];

    const vendorPoints: MapPointDto[] = vendorRows
      .map((v) => {
        const a = v.address;
        return mapPoint(
          v.id,
          v.legalName,
          a?.latitude ?? null,
          a?.longitude ?? null,
          'vendor',
          {
            precision: a?.geoPrecision ?? null,
            address: a?.addressLine ?? null,
            city: v.legalName,
            state: '',
          },
        );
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
              select: { latitude: true, longitude: true, geoPrecision: true, addressLine: true },
            },
          },
          orderBy: { legalName: 'asc' },
        })
      : [];

    const clientPoints: MapPointDto[] = clientRows
      .map((c) => {
        const a = c.address;
        const name = c.legalName || `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim();
        return mapPoint(
          c.id,
          name,
          a?.latitude ?? null,
          a?.longitude ?? null,
          'client',
          {
            precision: a?.geoPrecision ?? null,
            address: a?.addressLine ?? null,
            city: c.legalName,
            state: '',
          },
        );
      })
      .filter((p): p is MapPointDto => p !== null);

    // ── Ventas con coordenadas de cliente (para heatmap) ──
    // SalesInvoice no tiene deletedAt (no es soft-delete). Filtramos por fechas si se envían.
    const salesWithClientCoords = includeHeatmap
      ? await this.prisma.salesInvoice.findMany({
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
        })
      : [];

    // ── Modo clusters: puntos directos ──
    const allPoints: MapPointDto[] = [...branchPoints, ...vendorPoints, ...clientPoints];

    // ── Modo aggregated: agrupar por ciudad ──
    let heatmap: HeatmapCellDto[] = [];
    if (includeHeatmap && mode === 'aggregated') {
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
        const key = cityId ?? `${city ?? ''}|${state ?? ''}`;
        const existing = cityGroups.get(key);
        if (existing) {
          existing.count += 1;
          existing.value += value;
        } else {
          cityGroups.set(key, { lat, lng, count: 1, value, city: city ?? '', state: state ?? '' });
        }
      };

      for (const b of branchPoints) {
        addGroup(null, b.city, b.state, b.lat, b.lng, metric === 'revenue' ? b.value ?? 0 : 1);
      }
      for (const v of vendorPoints) {
        addGroup(null, v.city, v.state, v.lat, v.lng, metric === 'revenue' ? v.value ?? 0 : 1);
      }
      for (const c of clientPoints) {
        addGroup(null, c.city, c.state, c.lat, c.lng, metric === 'revenue' ? c.value ?? 0 : 1);
      }
      for (const s of salesWithClientCoords) {
        const addr = s.client.address;
        if (!addr?.latitude || !addr?.longitude) continue;
        const value = metric === 'revenue' ? Number(s.total) : 1;
        addGroup(addr.cityId ?? null, addr.city, addr.state, addr.latitude, addr.longitude, value);
      }

      heatmap = Array.from(cityGroups.entries()).map(([key, g]) => ({
        cityId: key.includes('|') ? undefined : key,
        city: g.city,
        state: g.state,
        lat: g.lat,
        lng: g.lng,
        count: g.count,
        value: g.value,
      }));
    }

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

    // ── Si hay demasiados clientes con coordenadas, forzar aggregated ──
    const forceAggregated =
      mode === 'clusters' && includeClients && clientPoints.length > POINTS_THRESHOLD;

    return {
      branches: branchPoints,
      vendors: vendorPoints,
      clients: forceAggregated ? [] : clientPoints,
      heatmap:
        forceAggregated || (includeHeatmap && mode === 'aggregated') ? heatmap : [],
      summary: {
        totalPoints: allPoints.length,
        mode: forceAggregated ? 'aggregated' : mode,
        withoutLocation,
      },
    };
  }
}
