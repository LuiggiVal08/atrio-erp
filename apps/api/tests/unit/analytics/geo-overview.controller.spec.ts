import { GeoOverviewController } from '../../../src/modules/analytics/infrastructure/geo-overview.controller';

describe('GeoOverviewController', () => {
  const serviceMock = {
    getCommercialMap: jest.fn(),
  };

  let controller: GeoOverviewController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new GeoOverviewController(serviceMock as any);
  });

  it('delegates to CommercialMapService.getCommercialMap with tenant id and query', async () => {
    const user = { effectiveTenantId: 'tenant-1' };
    const query = { layers: 'branches,vendors,clients,heatmap', metric: 'revenue' };
    const expected = { branches: [], vendors: [], clients: [], heatmap: [] };
    serviceMock.getCommercialMap.mockResolvedValue(expected);

    const result = await controller.getGeoOverview(user, query as any);

    expect(serviceMock.getCommercialMap).toHaveBeenCalledWith('tenant-1', query);
    expect(result).toEqual(expected);
  });
});
