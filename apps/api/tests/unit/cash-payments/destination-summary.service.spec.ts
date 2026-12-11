import { BadRequestException } from '@nestjs/common';

import { DestinationSummaryService } from '../../../src/modules/cash-payments/application/destination-summary.service';

describe('DestinationSummaryService', () => {
  let service: DestinationSummaryService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      tenant: { findUnique: jest.fn().mockResolvedValue({ baseCurrency: 'VES' }) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    service = new DestinationSummaryService(mockPrisma);
  });

  it('groups net daily inflow by destination and fills empty days', async () => {
    mockPrisma.$queryRaw.mockResolvedValue([
      { day: '2026-12-01', destination_type: 'CASH_DRAWER', gross: 250, deductions: 50 },
      { day: '2026-12-01', destination_type: 'BANK_ACCOUNT', gross: 100, deductions: 0 },
      { day: '2026-12-03', destination_type: 'WALLET', gross: 50, deductions: 10 },
    ]);

    const result = await service.getSummary('t1', '2026-12-01', '2026-12-03');

    expect(result).toMatchObject({
      currency: 'VES',
      period: { from: '2026-12-01', to: '2026-12-03' },
      totals: { gross: 400, deductions: 60, net: 340, cash: 200, bank: 100, wallet: 40 },
    });
    expect(result.days).toEqual([
      { date: '2026-12-01', cash: 200, bank: 100, wallet: 0, total: 300 },
      { date: '2026-12-02', cash: 0, bank: 0, wallet: 0, total: 0 },
      { date: '2026-12-03', cash: 0, bank: 0, wallet: 40, total: 40 },
    ]);
  });

  it('only aggregates sales and service payments, never supplier payments', async () => {
    await service.getSummary('t1', '2026-12-01', '2026-12-02');

    const sql = (mockPrisma.$queryRaw.mock.calls[0][0] as string[]).join('');
    expect(sql).toContain("document_type IN ('sales_order', 'sales_invoice', 'service_bill')");
    expect(sql).not.toContain('purchase_invoice');
  });

  it('returns zeroed days when there are no payments in the period', async () => {
    const result = await service.getSummary('t1', '2026-12-01', '2026-12-02');

    expect(result.totals).toMatchObject({
      gross: 0,
      deductions: 0,
      net: 0,
      cash: 0,
      bank: 0,
      wallet: 0,
    });
    expect(result.days).toEqual([
      { date: '2026-12-01', cash: 0, bank: 0, wallet: 0, total: 0 },
      { date: '2026-12-02', cash: 0, bank: 0, wallet: 0, total: 0 },
    ]);
  });

  it('rejects an inverted date range', async () => {
    await expect(service.getSummary('t1', '2026-12-02', '2026-12-01')).rejects.toThrow(
      BadRequestException,
    );
  });
});
