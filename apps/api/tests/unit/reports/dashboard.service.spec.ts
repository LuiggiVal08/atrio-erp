import { Test, TestingModule } from '@nestjs/testing';

import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { DashboardService } from '../../../src/modules/reports/application/dashboard.service';
import { REPORTS_REPOSITORY } from '../../../src/modules/reports/domain/report.repository.interface';

describe('DashboardService', () => {
  let service: DashboardService;

  const mockPrisma = {
    $queryRaw: jest.fn().mockResolvedValue([{ total: 1000 }]),
    client: { count: jest.fn().mockResolvedValue(10) },
    document: { count: jest.fn().mockResolvedValue(5) },
    tenant: {
      findUnique: jest.fn().mockResolvedValue({
        enabledModules: ['sales', 'inventory', 'client-vendor', 'cash-payments'],
      }),
    },
  };

  const mockRepo = {
    findWidgets: jest.fn().mockResolvedValue([]),
    createWidget: jest.fn(),
    updateWidget: jest.fn(),
    deleteWidget: jest.fn(),
  };

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: REPORTS_REPOSITORY, useValue: mockRepo },
      ],
    }).compile();
    service = module.get<DashboardService>(DashboardService);
  });

  it('should return summary KPIs', async () => {
    const result = await service.getSummary('tenant-1');
    expect(result).toHaveProperty('todaySales');
    expect(result).toHaveProperty('monthSales');
    expect(result).toHaveProperty('lowStockProducts');
    expect(result).toHaveProperty('ticketAverage');
    expect(result).toHaveProperty('todayOrderCount');
    expect(result).toHaveProperty('outOfStockProducts');
  });

  it('converts dashboard sales to the tenant base currency using the frozen rate', async () => {
    mockPrisma.$queryRaw.mockClear();
    mockPrisma.$queryRaw.mockResolvedValue([{ total: 1000 }]);

    await service.getSummary('tenant-1');

    const statements = mockPrisma.$queryRaw.mock.calls.map((call: any[]) =>
      Array.isArray(call[0]) ? call[0].join('') : String(call[0]),
    );
    expect(
      statements.some(
        (sql: string) => sql.includes('grand_total') && sql.includes('COALESCE(exchange_rate, 1)'),
      ),
    ).toBe(true);
  });

  it('should compute ticket average from monthly sales and paid invoice count', async () => {
    const result = await service.getSummary('tenant-1');
    expect(result.ticketAverage).toBe(200);
    expect(result.todayOrderCount).toBe(5);
  });

  it('should return sales trend grouped by month', async () => {
    mockPrisma.$queryRaw.mockClear();
    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { date: '2026-05-01', total: 500 },
      { date: '2026-06-01', total: 750 },
    ]);
    const result = await service.getSalesTrend(
      'tenant-1',
      new Date('2026-05-01'),
      new Date('2026-06-30'),
    );

    const sql = mockPrisma.$queryRaw.mock.calls[0]?.[0];
    const statement = Array.isArray(sql) ? sql.join('') : '';
    expect(statement).toContain('DATE_TRUNC');
    expect(statement).toContain('COALESCE(d.exchange_rate, 1)');
    expect(result).toEqual([
      { date: '2026-05-01', total: 500 },
      { date: '2026-06-01', total: 750 },
    ]);
  });
});
