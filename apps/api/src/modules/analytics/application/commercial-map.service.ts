import { Injectable } from '@nestjs/common';
import { PartnerRoleType } from '@prisma/client';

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

const DEFAULT_RADIUS_KM = 5;

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.asin(Math.sqrt(a));
  return R * c;
}

function fullName(firstName?: string | null, lastName?: string | null): string | undefined {
  if (!firstName && !lastName) return undefined;
  const first = (firstName ?? '').trim();
  const last = (lastName ?? '').trim();
  const combined = `${first} ${last}`.trim();
  return combined ? combined : undefined;
}

function coverageForNearbyClients(count: number): 'Alta' | 'Media' | 'Baja' | 'N/D' {
  if (count >= 100) return 'Alta';
  if (count >= 20) return 'Media';
  if (count > 0) return 'Baja';
  return 'N/D';
}

function zoneKey(city?: string | null, state?: string | null): string {
  const c = (city ?? '').trim();
  const s = (state ?? '').trim();
  return `${c}|${s}`.toLowerCase();
}

function zoneLabelFromKey(city?: string | null, state?: string | null): string {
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
  extra?: any,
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
    code: extra?.code ?? undefined,
    managerName: extra?.managerName ?? undefined,
  };
}

@Injectable()
export class CommercialMapService {
  constructor(private readonly prisma: PrismaService) {}

  async getCommercialMap(
    tenantId: string,
    dto: CommercialMapQueryDto,
  ): Promise<CommercialMapResponseDto> {
    // a) Capas
    let layers = dto.layers
      ? dto.layers.split(',').map((l) => l.trim())
      : ['branches', 'vendors', 'clients', 'heatmap'];
    const includeBranches = layers.includes('branches') || Boolean(dto.branchId);
    const includeVendors = layers.includes('vendors');
    const includeClients = layers.includes('clients');
    const includeHeatmap = layers.includes('heatmap');

    // b) Radio km
    const radiusKm = dto.radiusKm ?? DEFAULT_RADIUS_KM;

    // c) Query branches con code y managerEmployeeId
    const branchRows: any[] = includeBranches
      ? await this.prisma.branch.findMany({
          where: { tenantId, isActive: true },
          select: {
            id: true,
            name: true,
            code: true,
            managerEmployeeId: true,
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

    // d) Nombres de managers
    const managerNameById = new Map<string, string>();
    const managerIds: string[] = [];
    for (const b of branchRows) {
      if (b.managerEmployeeId != null) {
        managerIds.push(b.managerEmployeeId);
      }
    }
    if (managerIds.length > 0) {
      const employeeRows: any[] = await this.prisma.employee.findMany({
        where: { tenantId, id: { in: managerIds } },
        select: { id: true, firstName: true, lastName: true },
      });
      for (const e of employeeRows) {
        managerNameById.set(e.id, fullName(e.firstName, e.lastName)!);
      }
    }

    // e) Query salesInvoices con clientId: true
    const salesWithClientCoords: any[] = await this.prisma.salesInvoice.findMany({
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
        clientId: true,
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

    // f) Filtro branchId
    const selectedBranch = dto.branchId ? branchRows.find((b: any) => b.id === dto.branchId) : null;
    const branchFilterActive = Boolean(dto.branchId);

    // Filtrar sales por branch
    let salesFiltered: any[] = salesWithClientCoords;
    if (branchFilterActive) {
      if (!selectedBranch) {
        salesFiltered = [];
      } else {
        salesFiltered = salesWithClientCoords.filter((s: any) => {
          const addr = s.client.address;
          if (!addr?.latitude || !addr?.longitude) return false;
          const pLat = addr.latitude;
          const pLng = addr.longitude;
          const pCity = addr.city;
          const pState = addr.state;
          if (
            selectedBranch.addressRef?.latitude != null &&
            selectedBranch.addressRef?.longitude != null
          ) {
            return (
              haversineKm(
                selectedBranch.addressRef.latitude,
                selectedBranch.addressRef.longitude,
                pLat,
                pLng,
              ) <= radiusKm
            );
          }
          return zoneKey(pCity, pState) === zoneKey(selectedBranch.city, selectedBranch.state);
        });
      }
    }

    // Revenue/orders por clientId desde sales filtrado
    const revenueByClient = new Map<string, number>();
    const ordersByClient = new Map<string, number>();
    for (const s of salesFiltered) {
      const cid = s.clientId;
      const val = Number(s.total);
      revenueByClient.set(cid, (revenueByClient.get(cid) ?? 0) + val);
      ordersByClient.set(cid, (ordersByClient.get(cid) ?? 0) + 1);
    }

    // clientRows sin filtrar (para clientsWithoutLocation)
    const clientRows: any[] = includeClients
      ? await this.prisma.client.findMany({
          where: { tenantId, isActive: true },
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

    // clientPointsRaw antes de filtrar por branch
    // Partner rows (modelo unificado: clientes/proveedores como Partners con direcciones)
    let partnerClientPoints: MapPointDto[] = [];
    let partnerVendorPoints: MapPointDto[] = [];
    let partnerClientsWithoutLocation = 0;

    if (includeClients || includeVendors) {
      const pRows: any[] = await this.prisma.partner.findMany({
        where: { tenantId, status: 'ACTIVE', deletedAt: null },
        include: {
          canonicalAddresses: { where: { deletedAt: null } },
          roles: true,
        },
        orderBy: { legalName: 'asc' },
      });

      for (const p of pRows) {
        const roles: string[] = (p.roles ?? []).map((r: any) => r.role);
        const hasCustomerRole = roles.includes(PartnerRoleType.CUSTOMER);
        const hasSupplierRole = roles.includes(PartnerRoleType.SUPPLIER);

        const geoAddress = p.canonicalAddresses?.find(
          (a: any) => a.latitude != null && a.longitude != null,
        );

        if (geoAddress) {
          const point = mapPoint(
            p.id,
            p.legalName,
            geoAddress.latitude,
            geoAddress.longitude,
            hasCustomerRole ? 'client' : 'vendor',
            {
              precision: geoAddress.geoPrecision ?? null,
              address: geoAddress.line1 ?? null,
              city: geoAddress.city ?? null,
              state: geoAddress.state ?? null,
            },
          );
          if (point) {
            if (hasCustomerRole) partnerClientPoints.push({ ...point, type: 'client' as const });
            if (hasSupplierRole && !hasCustomerRole)
              partnerVendorPoints.push({ ...point, type: 'vendor' as const });
          }
        } else if (hasCustomerRole) {
          partnerClientsWithoutLocation++;
        }
      }
    }

    const clientPointsRaw: MapPointDto[] = [
      ...clientRows
        .map((c: any) => {
          const a = c.address;
          const name = c.legalName || `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim();
          return mapPoint(c.id, name, a?.latitude ?? null, a?.longitude ?? null, 'client', {
            precision: a?.geoPrecision ?? null,
            address: a?.addressLine ?? null,
            city: a?.city ?? null,
            state: a?.state ?? null,
          });
        })
        .filter((p): p is MapPointDto => p !== null),
      ...partnerClientPoints,
    ];

    // Aplicar filtrado branch a clientPoints
    let clientPoints: MapPointDto[] = clientPointsRaw;
    if (branchFilterActive) {
      if (!selectedBranch) {
        clientPoints = [];
      } else {
        clientPoints = clientPointsRaw.filter((point) => {
          const pLat = point.lat;
          const pLng = point.lng;
          const pCity = point.city;
          const pState = point.state;
          if (
            selectedBranch.addressRef?.latitude != null &&
            selectedBranch.addressRef?.longitude != null
          ) {
            return (
              haversineKm(
                selectedBranch.addressRef.latitude,
                selectedBranch.addressRef.longitude,
                pLat,
                pLng,
              ) <= radiusKm
            );
          }
          return zoneKey(pCity, pState) === zoneKey(selectedBranch.city, selectedBranch.state);
        });
      }
    }

    // Enriquecer clientPoints con value (revenue redondeado a 2 decimales, si 0 undefined)
    clientPoints = clientPoints.map((p) => {
      const rev = revenueByClient.get(p.id) ?? 0;
      const value = rev === 0 ? undefined : Number(rev.toFixed(2));
      return { ...p, value };
    });

    // Vendor rows/points
    let vendorPoints: MapPointDto[] = [];
    if (includeVendors) {
      const vRows: any[] = await this.prisma.vendor.findMany({
        where: { tenantId, isActive: true },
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
      });
      vendorPoints = [
        ...vRows
          .map((v: any) => {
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
                city: a?.city ?? null,
                state: a?.state ?? null,
              },
            );
          })
          .filter((p): p is MapPointDto => p !== null),
        ...partnerVendorPoints,
      ];
    }

    // Aplicar filtro branch a vendorPoints (si no hay branchFilterActive quedan iguales)
    let vendorPointsFiltered: MapPointDto[] = vendorPoints;
    if (branchFilterActive && selectedBranch) {
      vendorPointsFiltered = vendorPoints.filter((point) => {
        const pLat = point.lat;
        const pLng = point.lng;
        if (
          selectedBranch.addressRef?.latitude != null &&
          selectedBranch.addressRef?.longitude != null
        ) {
          return (
            haversineKm(
              selectedBranch.addressRef.latitude,
              selectedBranch.addressRef.longitude,
              pLat,
              pLng,
            ) <= radiusKm
          );
        }
        return (
          zoneKey(point.city!, point.state!) ===
          zoneKey(selectedBranch.city!, selectedBranch.state!)
        );
      });
    }

    // branchRowsForResponse
    const branchRowsForResponse = branchFilterActive
      ? selectedBranch
        ? [selectedBranch]
        : []
      : branchRows;

    // warehouse counts por sucursal
    const branchIdsForWarehouses = branchRowsForResponse.map((b: any) => b.id);
    const warehouseCounts = branchIdsForWarehouses.length
      ? await this.prisma.warehouse.groupBy({
          by: ['branchId'],
          where: { tenantId, branchId: { in: branchIdsForWarehouses }, isActive: true },
          _count: { _all: true },
        })
      : [];
    const warehouseCountByBranch = new Map<string, number>(
      warehouseCounts
        .filter((w: any) => w.branchId != null)
        .map((w: any) => [w.branchId as string, w._count._all]),
    );

    // Enriquecimiento de sucursales sobre branchRowsForResponse
    const enrichedBranchPoints: MapPointDto[] = branchRowsForResponse
      .map((b: any) => {
        // nearbyClientsCount: clientPoints SIN filtrar por branch que estén dentro del radiusKm
        let nearbyClientsCount = 0;
        for (const cp of clientPointsRaw) {
          if (cp == null) continue;
          const pLat = cp.lat;
          const pLng = cp.lng;
          const pCity = cp.city;
          const pState = cp.state;
          if (b.addressRef?.latitude != null && b.addressRef?.longitude != null) {
            if (
              haversineKm(b.addressRef.latitude, b.addressRef.longitude, pLat, pLng) <= radiusKm
            ) {
              nearbyClientsCount++;
            }
          } else {
            if (zoneKey(pCity, pState) === zoneKey(b.city, b.state)) {
              nearbyClientsCount++;
            }
          }
        }

        // nearbyVendorsCount: vendorPoints sin filtrar
        const nearbyVendorsCount = vendorPoints.length;

        const coverageRadiusMeters = radiusKm * 1000;
        const coverageLabel = coverageForNearbyClients(nearbyClientsCount);

        return mapPoint(
          b.id,
          b.name,
          b.addressRef?.latitude ?? null,
          b.addressRef?.longitude ?? null,
          'branch',
          {
            precision: b.addressRef?.geoPrecision ?? null,
            address: b.address,
            city: b.city,
            state: b.state,
            value: nearbyClientsCount,
            warehousesCount: warehouseCountByBranch.get(b.id) ?? 0,
            nearbyClientsCount,
            linkedVendorsCount: nearbyVendorsCount,
            coverageLabel,
            coverageRadiusMeters,
            code: b.code ?? undefined,
            managerName: b.managerEmployeeId ? managerNameById.get(b.managerEmployeeId) : undefined,
          },
        );
      })
      .filter((point): point is MapPointDto => point !== null);

    // Zonas/heatmap/ranking (h)
    const cityGroups = new Map<
      string,
      { lat: number; lng: number; count: number; value: number; city: string; state: string }
    >();

    const metric = dto.metric ?? 'revenue';

    if (metric === 'clients') {
      for (const c of clientPoints) {
        const key =
          c.city && c.state ? `${c.city.trim().toLowerCase()}|${c.state.trim().toLowerCase()}` : '';
        const existing = cityGroups.get(key);
        if (existing) {
          existing.count += 1;
          existing.value += 1;
        } else {
          cityGroups.set(key, {
            lat: c.lat,
            lng: c.lng,
            count: 1,
            value: 1,
            city: c.city!.trim(),
            state: c.state!.trim(),
          });
        }
      }
    } else {
      for (const s of salesFiltered) {
        const addr = s.client.address;
        if (!addr?.latitude || !addr?.longitude) continue;
        const value = metric === 'revenue' ? Number(s.total) : 1;
        const key = addr.cityId
          ? addr.cityId
          : `${(addr.city ?? '').trim().toLowerCase()}|${(addr.state ?? '').trim().toLowerCase()}`;
        const existing = cityGroups.get(key);
        if (existing) {
          existing.count += 1;
          existing.value += value;
        } else {
          cityGroups.set(key, {
            lat: addr.latitude,
            lng: addr.longitude,
            count: 1,
            value,
            city: (addr.city ?? '').trim(),
            state: (addr.state ?? '').trim(),
          });
        }
      }
    }

    if (cityGroups.size === 0) {
      for (const c of clientPoints) {
        const key =
          c.city && c.state ? `${c.city.trim().toLowerCase()}|${c.state.trim().toLowerCase()}` : '';
        const existing = cityGroups.get(key);
        if (existing) {
          existing.count += 1;
          existing.value += 1;
        } else {
          cityGroups.set(key, {
            lat: c.lat,
            lng: c.lng,
            count: 1,
            value: 1,
            city: c.city!.trim(),
            state: c.state!.trim(),
          });
        }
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
    const rankingTotal = rankingSource.reduce((acc: number, r: any) => acc + r.value, 0);
    const zoneRanking: ZoneRankingItemDto[] = rankingSource
      .slice(0, 3)
      .map((r: any, idx: number) => ({
        rank: idx + 1,
        zoneLabel: zoneLabelFromKey(r.city, r.state),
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

    // Conteo de sin ubicación
    const addressesWithoutLocation = await this.prisma.address.count({
      where: { tenantId, latitude: null, longitude: null },
    });

    const partnerAddressesWithoutLocation = await this.prisma.partnerAddress.count({
      where: {
        partner: { tenantId },
        latitude: null,
        longitude: null,
      },
    });

    const withoutLocation = addressesWithoutLocation + partnerAddressesWithoutLocation;
    const clientsWithoutLocation =
      Math.max(0, clientRows.length - clientPointsRaw.length + partnerClientPoints.length) +
      partnerClientsWithoutLocation;

    // forceAggregated
    const mode: CommercialMapMode = dto.mode ?? 'clusters';
    const forceAggregated = mode === 'clusters' && includeClients && clientPointsRaw.length > 2500;

    const heatmap = includeHeatmap || mode === 'aggregated' || forceAggregated ? heatmapAll : [];

    // allPoints
    const allPoints = [...enrichedBranchPoints, ...vendorPointsFiltered, ...clientPoints];

    return {
      branches: enrichedBranchPoints,
      vendors: vendorPointsFiltered,
      clients: forceAggregated ? [] : clientPoints,
      heatmap,
      zoneRanking,
      summary: {
        totalPoints: allPoints.length,
        mode: forceAggregated ? 'aggregated' : mode,
        withoutLocation,
        branchesCount: enrichedBranchPoints.length,
        vendorsCount: vendorPointsFiltered.length,
        clientsGeoCount: clientPoints.length,
        clientsWithoutLocation,
        topSalesFlow,
        radiusKm,
      },
    };
  }
}
