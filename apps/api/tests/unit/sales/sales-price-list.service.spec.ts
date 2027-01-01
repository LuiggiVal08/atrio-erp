import { BadRequestException } from '@nestjs/common';

import { SalesPriceListService } from '../../../src/modules/sales/application/sales-price-list.service';

describe('SalesPriceListService', () => {
  const prisma: any = {
    salesPriceList: { findFirst: jest.fn() },
    salesPriceListItem: { findFirst: jest.fn() },
  };

  beforeEach(() => jest.clearAllMocks());

  it('uses the list currency and applies the supplied sale rate with a snapshot', async () => {
    prisma.salesPriceList.findFirst.mockResolvedValue({
      id: 'list-1',
      currency: 'USD',
      isActive: true,
      validFrom: null,
      validTo: null,
    });
    prisma.salesPriceListItem.findFirst.mockResolvedValue({ price: 10, minQuantity: null });
    const service = new SalesPriceListService(prisma);

    await expect(
      service.resolvePrice({
        tenantId: 'tenant-1',
        productId: 'product-1',
        quantity: 2,
        currency: 'VES',
        exchangeRate: 40,
      }),
    ).resolves.toMatchObject({
      unitPrice: 400,
      priceListId: 'list-1',
      priceCurrency: 'USD',
      exchangeRate: 40,
      rateSource: 'PROVIDED_RATE',
    });
  });

  it('rejects a cross-currency list without a sale rate', async () => {
    prisma.salesPriceList.findFirst.mockResolvedValue({
      id: 'list-1',
      currency: 'USD',
      isActive: true,
      validFrom: null,
      validTo: null,
    });
    prisma.salesPriceListItem.findFirst.mockResolvedValue({ price: 10, minQuantity: null });
    const service = new SalesPriceListService(prisma);

    await expect(
      service.resolvePrice({
        tenantId: 'tenant-1',
        productId: 'product-1',
        quantity: 1,
        currency: 'VES',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  type PriceListRow = {
    id: string;
    tenantId: string;
    currency: string;
    isActive: boolean;
    isDefault: boolean;
    branchId: string | null;
    segment: string | null;
    priority: number;
    validFrom: Date | null;
    validTo: Date | null;
    createdAt: Date;
  };

  const baseList = (overrides: Partial<PriceListRow> & { id: string }): PriceListRow => ({
    tenantId: 'tenant-1',
    currency: 'USD',
    isActive: true,
    isDefault: true,
    branchId: null,
    segment: null,
    priority: 0,
    validFrom: null,
    validTo: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  });

  const matchesWhere = (row: Record<string, unknown>, where: Record<string, any>): boolean =>
    Object.entries(where).every(([key, condition]) => {
      if (key === 'AND') {
        return (condition as Record<string, any>[]).every((c) => matchesWhere(row, c));
      }
      if (key === 'OR') {
        return (condition as Record<string, any>[]).some((c) => matchesWhere(row, c));
      }
      if (condition && typeof condition === 'object' && !(condition instanceof Date)) {
        const value = row[key] as Date | null;
        if ('lte' in condition && !(value !== null && value <= condition.lte)) return false;
        if ('gte' in condition && !(value !== null && value >= condition.gte)) return false;
        return true;
      }
      return row[key] === condition;
    });

  const mockPriceListsTable = (rows: PriceListRow[]) => {
    prisma.salesPriceList.findFirst.mockImplementation(
      ({ where, orderBy }: { where: Record<string, any>; orderBy?: Record<string, string>[] }) => {
        const filtered = rows.filter((row) => matchesWhere(row, where));
        const sorted = [...filtered].sort((a, b) => {
          for (const clause of orderBy ?? []) {
            for (const [field, dir] of Object.entries(clause) as [
              keyof PriceListRow,
              'asc' | 'desc',
            ][]) {
              const left = a[field];
              const right = b[field];
              if (left === right) continue;
              if (left === null || left === undefined) return dir === 'asc' ? 1 : -1;
              if (right === null || right === undefined) return dir === 'asc' ? -1 : 1;
              const cmp = (left as any) < (right as any) ? -1 : 1;
              return dir === 'asc' ? cmp : -cmp;
            }
          }
          return 0;
        });
        return Promise.resolve(sorted[0] ?? null);
      },
    );
  };

  it('picks the higher-priority list over a newer default list', async () => {
    mockPriceListsTable([
      baseList({
        id: 'list-priority-0',
        priority: 0,
        createdAt: new Date('2026-06-01T00:00:00.000Z'),
      }),
      baseList({
        id: 'list-priority-10',
        priority: 10,
        createdAt: new Date('2025-12-01T00:00:00.000Z'),
      }),
    ]);
    prisma.salesPriceListItem.findFirst.mockResolvedValue({ price: 80, minQuantity: null });
    const service = new SalesPriceListService(prisma);

    const result = await service.resolvePrice({
      tenantId: 'tenant-1',
      productId: 'product-1',
      quantity: 1,
    });

    expect(result).toMatchObject({ priceListId: 'list-priority-10', unitPrice: 80 });
    expect(prisma.salesPriceList.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ priority: 'desc' }, { branchId: 'desc' }, { createdAt: 'desc' }],
      }),
    );
  });

  it('selects the segment-specific list when the input segment matches', async () => {
    mockPriceListsTable([
      baseList({
        id: 'list-generic',
        segment: null,
        priority: 0,
        createdAt: new Date('2026-06-01T00:00:00.000Z'),
      }),
      baseList({
        id: 'list-vip',
        segment: 'VIP',
        priority: 5,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      }),
    ]);
    prisma.salesPriceListItem.findFirst.mockResolvedValue({ price: 90, minQuantity: null });
    const service = new SalesPriceListService(prisma);

    const result = await service.resolvePrice({
      tenantId: 'tenant-1',
      productId: 'product-1',
      quantity: 1,
      segment: 'VIP',
    });

    expect(result).toMatchObject({ priceListId: 'list-vip', unitPrice: 90 });
    expect(prisma.salesPriceList.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([{ OR: [{ segment: null }, { segment: 'VIP' }] }]),
        }),
      }),
    );
  });

  it('falls back to the generic list when no list matches the input segment', async () => {
    mockPriceListsTable([
      baseList({
        id: 'list-generic',
        segment: null,
        priority: 0,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      }),
      baseList({
        id: 'list-vip',
        segment: 'VIP',
        priority: 10,
        createdAt: new Date('2026-06-01T00:00:00.000Z'),
      }),
    ]);
    prisma.salesPriceListItem.findFirst.mockResolvedValue({ price: 100, minQuantity: null });
    const service = new SalesPriceListService(prisma);

    const result = await service.resolvePrice({
      tenantId: 'tenant-1',
      productId: 'product-1',
      quantity: 1,
      segment: 'WHOLESALE',
    });

    expect(result).toMatchObject({ priceListId: 'list-generic', unitPrice: 100 });
  });

  it('does not select a VIP list when no segment is requested (only segment: null lists are eligible)', async () => {
    mockPriceListsTable([
      baseList({
        id: 'list-generic',
        segment: null,
        priority: 0,
        createdAt: new Date('2026-06-01T00:00:00.000Z'),
      }),
      baseList({
        id: 'list-vip',
        segment: 'VIP',
        priority: 10,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      }),
    ]);
    prisma.salesPriceListItem.findFirst.mockResolvedValue({ price: 100, minQuantity: null });
    const service = new SalesPriceListService(prisma);

    const result = await service.resolvePrice({
      tenantId: 'tenant-1',
      productId: 'product-1',
      quantity: 1,
      // NOTE: no `segment` property — this should only match lists with segment: null
    });

    expect(result).toMatchObject({ priceListId: 'list-generic', unitPrice: 100 });
    expect(prisma.salesPriceList.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([{ segment: null }]),
        }),
      }),
    );
  });

  it('selects the segment-specific list when input segment is VIP', async () => {
    mockPriceListsTable([
      baseList({
        id: 'list-generic',
        segment: null,
        priority: 0,
        createdAt: new Date('2026-06-01T00:00:00.000Z'),
      }),
      baseList({
        id: 'list-vip',
        segment: 'VIP',
        priority: 5,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      }),
    ]);
    prisma.salesPriceListItem.findFirst.mockResolvedValue({ price: 90, minQuantity: null });
    const service = new SalesPriceListService(prisma);

    const result = await service.resolvePrice({
      tenantId: 'tenant-1',
      productId: 'product-1',
      quantity: 1,
      segment: 'VIP',
    });

    expect(result).toMatchObject({ priceListId: 'list-vip', unitPrice: 90 });
    expect(prisma.salesPriceList.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([{ OR: [{ segment: null }, { segment: 'VIP' }] }]),
        }),
      }),
    );
  });
});
