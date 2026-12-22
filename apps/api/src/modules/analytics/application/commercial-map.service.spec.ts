import { CommercialMapService } from './commercial-map.service';

describe('CommercialMapService', () => {
  const prismaMock = {
    branch: { findMany: jest.fn() },
    vendor: { findMany: jest.fn() },
    client: { findMany: jest.fn() },
    salesInvoice: { findMany: jest.fn() },
    warehouse: { groupBy: jest.fn() },
    address: { count: jest.fn() },
    partnerAddress: { count: jest.fn() },
  };

  let service: CommercialMapService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CommercialMapService(prismaMock as any);
  });

  it('returns summary KPIs, zone ranking and branch detail fields', async () => {
    prismaMock.branch.findMany.mockResolvedValue([
      {
        id: 'b1',
        name: 'Sede Principal Caracas',
        address: 'Av 1',
        city: 'Caracas',
        state: 'DC',
        addressRef: { latitude: 10.5, longitude: -66.9, geoPrecision: 'CITY' },
      },
    ]);
    prismaMock.vendor.findMany.mockResolvedValue([
      {
        id: 'v1',
        legalName: 'Proveedor Uno',
        address: {
          latitude: 10.49,
          longitude: -66.88,
          geoPrecision: 'CITY',
          addressLine: 'Calle 1',
          city: 'Caracas',
          state: 'DC',
        },
      },
    ]);
    prismaMock.client.findMany.mockResolvedValue([
      {
        id: 'c1',
        legalName: 'Cliente Uno',
        firstName: null,
        lastName: null,
        address: {
          latitude: 10.48,
          longitude: -66.87,
          geoPrecision: 'CITY',
          addressLine: 'Calle 2',
          city: 'Caracas',
          state: 'DC',
        },
      },
      {
        id: 'c2',
        legalName: 'Cliente Sin Geo',
        firstName: null,
        lastName: null,
        address: {
          latitude: null,
          longitude: null,
          geoPrecision: null,
          addressLine: null,
          city: null,
          state: null,
        },
      },
    ]);
    prismaMock.salesInvoice.findMany.mockResolvedValue([
      {
        id: 's1',
        total: 100,
        client: {
          address: {
            latitude: 10.48,
            longitude: -66.87,
            city: 'Caracas',
            state: 'DC',
            cityId: null,
          },
        },
      },
      {
        id: 's2',
        total: 50,
        client: {
          address: {
            latitude: 10.48,
            longitude: -66.87,
            city: 'Caracas',
            state: 'DC',
            cityId: null,
          },
        },
      },
    ]);
    prismaMock.warehouse.groupBy.mockResolvedValue([{ branchId: 'b1', _count: { _all: 2 } }]);
    prismaMock.address.count.mockResolvedValue(3);
    prismaMock.partnerAddress.count.mockResolvedValue(1);

    const result = await service.getCommercialMap('tenant-1', {
      layers: 'branches,vendors,clients,heatmap',
      metric: 'revenue',
      mode: 'clusters',
    } as any);

    expect(result.summary.branchesCount).toBe(1);
    expect(result.summary.vendorsCount).toBe(1);
    expect(result.summary.clientsGeoCount).toBe(1);
    expect(result.summary.clientsWithoutLocation).toBe(1);
    expect(result.summary.withoutLocation).toBe(4);
    expect(result.summary.topSalesFlow).toMatchObject({
      zoneLabel: 'Caracas / DC',
      value: 150,
      percent: 100,
    });
    expect(result.zoneRanking[0]).toMatchObject({ rank: 1, zoneLabel: 'Caracas / DC', value: 150 });
    expect(result.branches[0]).toMatchObject({
      id: 'b1',
      warehousesCount: 2,
      nearbyClientsCount: 1,
      coverageLabel: 'Baja',
    });
    expect(result.branches[0].linkedVendorsCount).toBeUndefined();
    expect(result.heatmap[0].count).toBe(2);
  });

  it('returns null top flow and empty ranking when there is no geolocated sales/clients data', async () => {
    prismaMock.branch.findMany.mockResolvedValue([]);
    prismaMock.vendor.findMany.mockResolvedValue([]);
    prismaMock.client.findMany.mockResolvedValue([]);
    prismaMock.salesInvoice.findMany.mockResolvedValue([]);
    prismaMock.warehouse.groupBy.mockResolvedValue([]);
    prismaMock.address.count.mockResolvedValue(0);
    prismaMock.partnerAddress.count.mockResolvedValue(0);

    const result = await service.getCommercialMap('tenant-1', {
      layers: 'branches,vendors,clients,heatmap',
    } as any);

    expect(result.summary.totalPoints).toBe(0);
    expect(result.summary.topSalesFlow).toBeNull();
    expect(result.zoneRanking).toEqual([]);
    expect(result.heatmap).toEqual([]);
  });
});
