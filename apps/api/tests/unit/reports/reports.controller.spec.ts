import { ReportsController } from '../../../src/modules/reports/infrastructure/reports.controller';

describe('ReportsController - dashboard KPI preferences', () => {
  const repo = {
    findWidgetByType: jest.fn(),
    upsertWidgetByType: jest.fn(),
  };

  const request = {
    user: { effectiveTenantId: 'tenant-1', id: 'user-1' },
  };

  let controller: ReportsController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new ReportsController(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      repo as any,
      {} as any,
    );
  });

  it('returns null when the current user has no saved selection', async () => {
    repo.findWidgetByType.mockResolvedValue(null);

    await expect(controller.getDashboardKpis(request)).resolves.toEqual({ kpis: null });
    expect(repo.findWidgetByType).toHaveBeenCalledWith('tenant-1', 'user-1', 'kpi-selection');
  });

  it('returns the saved selection of the current user', async () => {
    repo.findWidgetByType.mockResolvedValue({
      config: { kpis: ['monthSales', 'todaySales'] },
    });

    await expect(controller.getDashboardKpis(request)).resolves.toEqual({
      kpis: ['monthSales', 'todaySales'],
    });
  });

  it('upserts the selection scoped to the current user', async () => {
    repo.upsertWidgetByType.mockResolvedValue({
      config: { kpis: ['monthSales'] },
    });

    const result = await controller.updateDashboardKpis(request, {
      kpis: ['monthSales'],
    });

    expect(repo.upsertWidgetByType).toHaveBeenCalledWith(
      'tenant-1',
      'user-1',
      'kpi-selection',
      { kpis: ['monthSales'] },
    );
    expect(result).toEqual({ kpis: ['monthSales'] });
  });
});
