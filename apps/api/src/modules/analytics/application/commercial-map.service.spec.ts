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
    employee: { findMany: jest.fn() },
    partner: { findMany: jest.fn() },
  };

  let service: CommercialMapService;

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.employee.findMany.mockResolvedValue([]);
    prismaMock.partner.findMany.mockResolvedValue([]);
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
    expect(result.branches[0].linkedVendorsCount).toBe(1);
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

  it('applies branchId + radiusKm filter and exposes branch code and managerName', async () => {
    prismaMock.branch.findMany.mockResolvedValue([
      {
        id: 'b1',
        name: 'Sede Caracas',
        code: 'SEDE-CCS',
        managerEmployeeId: 'emp-1',
        address: 'Av Principal',
        city: 'Caracas',
        state: 'DC',
        addressRef: { latitude: 10.48, longitude: -66.9 },
      },
    ]);
    prismaMock.employee.findMany.mockResolvedValue([
      { id: 'emp-1', firstName: 'Ana', lastName: 'Pérez' },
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
      {
        id: 'v2',
        legalName: 'Proveedor Dos',
        address: {
          latitude: 10.2,
          longitude: -67.5,
          geoPrecision: 'CITY',
          addressLine: 'Calle 2',
          city: 'Caracas',
          state: 'DC',
        },
      },
    ]);
    prismaMock.client.findMany.mockResolvedValue([
      {
        id: 'c1',
        legalName: 'Cliente Cerca',
        firstName: null,
        lastName: null,
        address: {
          latitude: 10.49,
          longitude: -66.91,
          geoPrecision: 'CITY',
          addressLine: 'Calle 3',
          city: 'Caracas',
          state: 'DC',
        },
      },
      {
        id: 'c2',
        legalName: 'Cliente Lejos',
        firstName: null,
        lastName: null,
        address: {
          latitude: 10.2,
          longitude: -67.5,
          geoPrecision: 'CITY',
          addressLine: 'Calle 4',
          city: 'Caracas',
          state: 'DC',
        },
      },
    ]);
    prismaMock.salesInvoice.findMany.mockResolvedValue([]);

    const result = await service.getCommercialMap('tenant-1', {
      layers: 'branches,vendors,clients,heatmap',
      branchId: 'b1',
      radiusKm: 5,
      metric: 'revenue',
      mode: 'clusters',
    } as any);

    expect(result.branches.length).toBe(1);
    expect(result.branches[0].code).toBe('SEDE-CCS');
    expect(result.branches[0].managerName).toBe('Ana Pérez');
    expect(result.branches.length).toBe(1);
    expect(result.clients.length).toBe(1);
    expect(result.vendors.length).toBe(1);
    expect(result.summary.radiusKm).toBe(5);
  });

  it('defaults to all layers when layers is omitted', async () => {
    prismaMock.branch.findMany.mockResolvedValue([]);
    prismaMock.vendor.findMany.mockResolvedValue([]);
    prismaMock.client.findMany.mockResolvedValue([]);
    prismaMock.salesInvoice.findMany.mockResolvedValue([]);

    await service.getCommercialMap('tenant-1', {
      metric: 'revenue',
      mode: 'clusters',
    } as any);

    expect(prismaMock.branch.findMany).toHaveBeenCalled();
    expect(prismaMock.vendor.findMany).toHaveBeenCalled();
    expect(prismaMock.client.findMany).toHaveBeenCalled();
  });

  it('omits branches without coordinates instead of returning null entries', async () => {
    prismaMock.branch.findMany.mockResolvedValue([
      {
        id: 'b-no-geo',
        name: 'Sede Sin Ubicación',
        code: null,
        managerEmployeeId: null,
        address: 'Av Sin Geocodificar',
        city: 'Caracas',
        state: 'DC',
        addressRef: null,
      },
    ]);
    prismaMock.vendor.findMany.mockResolvedValue([]);
    prismaMock.client.findMany.mockResolvedValue([]);
    prismaMock.salesInvoice.findMany.mockResolvedValue([]);
    prismaMock.warehouse.groupBy.mockResolvedValue([]);
    prismaMock.address.count.mockResolvedValue(0);
    prismaMock.partnerAddress.count.mockResolvedValue(0);

    const result = await service.getCommercialMap('tenant-1', {
      layers: 'branches,vendors,clients,heatmap',
      metric: 'revenue',
      mode: 'clusters',
    } as any);

    expect(result.branches).toEqual([]);
    expect(result.summary.branchesCount).toBe(0);
    expect(result.summary.totalPoints).toBe(0);
  });

  it('supports clients metric aggregating by client count', async () => {
    prismaMock.branch.findMany.mockResolvedValue([]);
    prismaMock.vendor.findMany.mockResolvedValue([]);
    prismaMock.client.findMany.mockResolvedValue([
      {
        id: 'c1',
        legalName: 'Cliente Valencia 1',
        firstName: null,
        lastName: null,
        address: {
          latitude: 10.5,
          longitude: -67.0,
          geoPrecision: 'CITY',
          addressLine: 'Calle 1',
          city: 'Valencia',
          state: 'Carabobo',
        },
      },
      {
        id: 'c2',
        legalName: 'Cliente Valencia 2',
        firstName: null,
        lastName: null,
        address: {
          latitude: 10.51,
          longitude: -67.01,
          geoPrecision: 'CITY',
          addressLine: 'Calle 2',
          city: 'Valencia',
          state: 'Carabobo',
        },
      },
      {
        id: 'c3',
        legalName: 'Cliente Caracas',
        firstName: null,
        lastName: null,
        address: {
          latitude: 10.9,
          longitude: -66.8,
          geoPrecision: 'CITY',
          addressLine: 'Calle 3',
          city: 'Caracas',
          state: 'DC',
        },
      },
    ]);
    prismaMock.salesInvoice.findMany.mockResolvedValue([]);

    const result = await service.getCommercialMap('tenant-1', {
      layers: 'branches,vendors,clients,heatmap',
      metric: 'clients',
      mode: 'clusters',
    } as any);

    expect(result.zoneRanking[0].zoneLabel).toBe('Valencia / Carabobo');
    expect(result.zoneRanking[0].value).toBe(2);
  });
});
