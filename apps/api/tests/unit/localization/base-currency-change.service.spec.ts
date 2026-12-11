import { BadRequestException, ConflictException } from '@nestjs/common';

import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { BaseCurrencyChangeService } from '../../../src/modules/localization/application/base-currency-change.service';

const NOW = new Date('2026-11-24T12:00:00Z');

interface RateRow {
  id: string;
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  date: Date;
  source: string;
}

function makePrisma(options: {
  baseCurrency?: string;
  referenceCurrency?: string | null;
  rates?: RateRow[];
  products?: Array<{ id: string; unitPrice: number; costPrice: number }>;
  histories?: Array<{ id: string; unitCost: number }>;
  suppliers?: Array<{ id: string; unitCost: number; lastCost: number }>;
  alreadyNormalized?: boolean;
  alreadyRestored?: boolean;
}) {
  const rates = options.rates ?? [];
  const products = options.products ?? [];
  const histories = options.histories ?? [];
  const suppliers = options.suppliers ?? [];

  const tx = {
    tenant: {
      findUnique: jest.fn().mockResolvedValue({
        baseCurrency: options.baseCurrency ?? 'VES',
        referenceCurrency: options.referenceCurrency ?? 'USD',
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    tenantCurrency: {
      findFirst: jest.fn(async ({ where }: any) => ({
        currency: where?.currency ?? 'COP',
        isBase: false,
        isEnabled: true,
      })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      upsert: jest.fn().mockResolvedValue({}),
    },
    currencyRate: {
      findFirst: jest.fn(async ({ where }: any) => {
        const row = rates.find(
          (item) =>
            item.fromCurrency === where.fromCurrency && item.toCurrency === where.toCurrency,
        );
        if (!row) return null;
        if (where.date?.lte && row.date > where.date.lte) return null;
        return row;
      }),
    },
    product: {
      findMany: jest.fn().mockResolvedValue(products),
      count: jest.fn().mockResolvedValue(products.length),
      update: jest.fn().mockResolvedValue({}),
    },
    productCostHistory: {
      findMany: jest.fn().mockResolvedValue(histories),
      count: jest.fn().mockResolvedValue(histories.length),
      update: jest.fn().mockResolvedValue({}),
    },
    productSupplier: {
      findMany: jest.fn().mockResolvedValue(suppliers),
      count: jest.fn().mockResolvedValue(suppliers.length),
      update: jest.fn().mockResolvedValue({}),
    },
    priceList: {
      count: jest.fn().mockResolvedValue(0),
    },
    document: {
      count: jest.fn().mockResolvedValue(0),
    },
    currencyBaseChange: {
      create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      findFirst: jest.fn(async ({ where }: any) => {
        const eventType = where?.rateUsages?.equals;
        if (eventType === 'REFERENCE_PRICE_RESTORE') {
          return options.alreadyRestored ? { id: 'restore-0' } : null;
        }
        return options.alreadyNormalized ? { id: 'audit-0' } : null;
      }),
    },
  };

  const prisma = {
    ...tx,
    $transaction: jest.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
  } as unknown as PrismaService;

  return { prisma, tx };
}

describe('BaseCurrencyChangeService', () => {
  it('previews a direct old base to new base rate', async () => {
    const { prisma } = makePrisma({
      rates: [
        {
          id: 'rate-ves-cop',
          fromCurrency: 'VES',
          toCurrency: 'COP',
          rate: 80,
          date: NOW,
          source: 'manual',
        },
      ],
    });
    const service = new BaseCurrencyChangeService(prisma);

    const result = await service.preview('tenant-1', 'COP', undefined, NOW);

    expect(result).toEqual(
      expect.objectContaining({
        fromCurrency: 'VES',
        toCurrency: 'COP',
        rate: 80,
        pivotCurrency: null,
        maxRateAgeDays: 7,
      }),
    );
    expect(result.rateUsages).toHaveLength(1);
  });

  it('derives the cross rate through the current reference currency', async () => {
    const { prisma } = makePrisma({
      referenceCurrency: 'USD',
      rates: [
        {
          id: 'r1',
          fromCurrency: 'VES',
          toCurrency: 'USD',
          rate: 0.02,
          date: NOW,
          source: 'manual',
        },
        {
          id: 'r2',
          fromCurrency: 'COP',
          toCurrency: 'USD',
          rate: 0.00025,
          date: NOW,
          source: 'manual',
        },
      ],
    });
    const service = new BaseCurrencyChangeService(prisma);

    const result = await service.preview('tenant-1', 'COP', undefined, NOW);

    expect(result.rate).toBeCloseTo(80, 8);
    expect(result.pivotCurrency).toBe('USD');
    expect(result.rateUsages).toHaveLength(2);
  });

  it('ignores a pivot equal to the target currency', async () => {
    const { prisma } = makePrisma({
      referenceCurrency: 'USD',
      rates: [
        {
          id: 'r1',
          fromCurrency: 'USD',
          toCurrency: 'VES',
          rate: 922.5637,
          date: NOW,
          source: 'sync',
        },
      ],
    });
    const service = new BaseCurrencyChangeService(prisma);

    const result = await service.preview('tenant-1', 'USD', 'USD', NOW);

    expect(result).toEqual(
      expect.objectContaining({
        fromCurrency: 'VES',
        toCurrency: 'USD',
        pivotCurrency: null,
        rate: 1 / 922.5637,
      }),
    );
  });

  it('rejects the change when no fresh rate can be resolved', async () => {
    const { prisma } = makePrisma({ rates: [] });
    const service = new BaseCurrencyChangeService(prisma);

    await expect(service.preview('tenant-1', 'COP', undefined, NOW)).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.preview('tenant-1', 'COP', undefined, NOW)).rejects.toThrow(
      /Tasas de cambio/,
    );
  });

  it('converts only base-denominated masters and writes the audit row', async () => {
    const { prisma, tx } = makePrisma({
      rates: [
        {
          id: 'rate-ves-cop',
          fromCurrency: 'VES',
          toCurrency: 'COP',
          rate: 80,
          date: NOW,
          source: 'manual',
        },
      ],
      products: [
        { id: 'p1', unitPrice: 10, costPrice: 5 },
        { id: 'p2', unitPrice: 8.5, costPrice: 5.1 },
      ],
      histories: [{ id: 'h1', unitCost: 10 }],
      suppliers: [{ id: 's1', unitCost: 20, lastCost: 15 }],
    });
    const service = new BaseCurrencyChangeService(prisma);

    const result = await service.change(
      'tenant-1',
      { expectedBase: 'VES', target: 'COP', confirm: true },
      'user-1',
      NOW,
    );

    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { unitPrice: 800, costPrice: 400 },
    });
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'p2' },
      data: { unitPrice: 680, costPrice: 408 },
    });
    expect(tx.productCostHistory.update).toHaveBeenCalledWith({
      where: { id: 'h1' },
      data: { unitCost: 800 },
    });
    expect(tx.productSupplier.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { unitCost: 1600, lastCost: 1200 },
    });
    expect(tx.tenant.update).toHaveBeenCalledWith({
      where: { id: 'tenant-1' },
      data: { baseCurrency: 'COP' },
    });
    expect(tx.currencyBaseChange.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 'tenant-1',
          fromCurrency: 'VES',
          toCurrency: 'COP',
          rate: 80,
          createdBy: 'user-1',
          affectedCounts: { products: 2, productCostHistory: 1, productSupplier: 1 },
        }),
      }),
    );
    expect(result.affectedCounts).toEqual({
      products: 2,
      productCostHistory: 1,
      productSupplier: 1,
    });
  });

  it('refuses a stale expectedBase without starting a transaction', async () => {
    const {
      prisma,
      prisma: raw,
      tx,
    } = makePrisma({
      rates: [
        {
          id: 'rate-ves-cop',
          fromCurrency: 'VES',
          toCurrency: 'COP',
          rate: 80,
          date: NOW,
          source: 'manual',
        },
      ],
    });
    const service = new BaseCurrencyChangeService(prisma);

    await expect(
      service.change(
        'tenant-1',
        { expectedBase: 'USD', target: 'COP', confirm: true },
        'user-1',
        NOW,
      ),
    ).rejects.toThrow(ConflictException);

    expect((raw as any).$transaction).not.toHaveBeenCalled();
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it('previews denomination normalization using the same rate the POS uses to display the source currency', async () => {
    const { prisma } = makePrisma({
      baseCurrency: 'VES',
      referenceCurrency: 'USD',
      rates: [
        {
          id: 'rate-usd-ves',
          fromCurrency: 'USD',
          toCurrency: 'VES',
          rate: 922.5637,
          date: NOW,
          source: 'sync',
        },
      ],
      products: [{ id: 'p1', unitPrice: 8.5, costPrice: 5.1 }],
    });
    const service = new BaseCurrencyChangeService(prisma);

    const result = await service.previewDenomination('tenant-1', 'USD', 'VES', NOW);

    expect(result).toEqual(
      expect.objectContaining({
        fromCurrency: 'USD',
        toCurrency: 'VES',
        pivotCurrency: null,
        rate: 922.5637,
      }),
    );
    expect(result.rateUsages).toHaveLength(1);
  });

  it('converts USD-captured masters into the base currency without changing the tenant base', async () => {
    const { prisma, tx } = makePrisma({
      baseCurrency: 'VES',
      referenceCurrency: 'USD',
      rates: [
        {
          id: 'rate-usd-ves',
          fromCurrency: 'USD',
          toCurrency: 'VES',
          rate: 922.5637,
          date: NOW,
          source: 'sync',
        },
      ],
      products: [
        { id: 'p1', unitPrice: 8.5, costPrice: 5.1 },
        { id: 'p2', unitPrice: 0.65, costPrice: 0.32 },
      ],
      histories: [{ id: 'h1', unitCost: 8.5 }],
      suppliers: [{ id: 's1', unitCost: 5.1, lastCost: 8.5 }],
    });
    const service = new BaseCurrencyChangeService(prisma);

    const result = await service.normalizeDenomination(
      'tenant-1',
      { sourceCurrency: 'USD', expectedBase: 'VES', confirm: true },
      'user-1',
      NOW,
    );

    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { unitPrice: 7841.79, costPrice: 4705.07 },
    });
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'p2' },
      data: { unitPrice: 599.67, costPrice: 295.22 },
    });
    expect(tx.productCostHistory.update).toHaveBeenCalledWith({
      where: { id: 'h1' },
      data: { unitCost: 7841.79 },
    });
    expect(tx.productSupplier.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { unitCost: 4705.07, lastCost: 7841.79 },
    });
    expect(tx.tenant.update).not.toHaveBeenCalled();
    expect(tx.tenantCurrency.updateMany).not.toHaveBeenCalled();
    expect(tx.currencyBaseChange.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 'tenant-1',
          fromCurrency: 'USD',
          toCurrency: 'VES',
          rate: 922.5637,
          createdBy: 'user-1',
          rateUsages: expect.objectContaining({
            eventType: 'MASTER_DENOMINATION_NORMALIZATION',
          }),
        }),
      }),
    );
    expect(result.affectedCounts).toEqual({
      products: 2,
      productCostHistory: 1,
      productSupplier: 1,
    });
  });

  it('refuses to normalize denomination twice', async () => {
    const { prisma, tx } = makePrisma({
      alreadyNormalized: true,
      rates: [
        {
          id: 'rate-usd-ves',
          fromCurrency: 'USD',
          toCurrency: 'VES',
          rate: 922.5637,
          date: NOW,
          source: 'sync',
        },
      ],
    });
    const service = new BaseCurrencyChangeService(prisma);

    await expect(
      service.normalizeDenomination(
        'tenant-1',
        { sourceCurrency: 'USD', expectedBase: 'VES', confirm: true },
        'user-1',
        NOW,
      ),
    ).rejects.toThrow(ConflictException);
    expect(tx.currencyBaseChange.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          rateUsages: { path: ['eventType'], equals: 'MASTER_DENOMINATION_NORMALIZATION' },
        }),
      }),
    );
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it('previews restoring reference prices with the inverse rate', async () => {
    const { prisma } = makePrisma({
      referenceCurrency: 'USD',
      rates: [
        {
          id: 'rate-usd-ves',
          fromCurrency: 'USD',
          toCurrency: 'VES',
          rate: 922.5637,
          date: NOW,
          source: 'sync',
        },
      ],
    });
    const service = new BaseCurrencyChangeService(prisma);

    const result = await service.previewReferenceRestore('tenant-1', 'USD', NOW);

    expect(result).toEqual(
      expect.objectContaining({
        fromCurrency: 'VES',
        toCurrency: 'USD',
        pivotCurrency: null,
        rate: 1 / 922.5637,
      }),
    );
  });

  it('restores reference prices and records a compensating audit row', async () => {
    const { prisma, tx } = makePrisma({
      referenceCurrency: 'USD',
      rates: [
        {
          id: 'rate-usd-ves',
          fromCurrency: 'USD',
          toCurrency: 'VES',
          rate: 922.5637,
          date: NOW,
          source: 'sync',
        },
      ],
      products: [
        { id: 'p1', unitPrice: 7841.79, costPrice: 4705.07 },
        { id: 'p2', unitPrice: 599.67, costPrice: 295.22 },
      ],
      histories: [{ id: 'h1', unitCost: 7841.79 }],
      suppliers: [{ id: 's1', unitCost: 4705.07, lastCost: 7841.79 }],
    });
    const service = new BaseCurrencyChangeService(prisma);

    const result = await service.restoreReferenceDenomination(
      'tenant-1',
      { referenceCurrency: 'USD', confirm: true },
      'user-1',
      NOW,
    );

    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { unitPrice: 8.5, costPrice: 5.1 },
    });
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'p2' },
      data: { unitPrice: 0.65, costPrice: 0.32 },
    });
    expect(tx.productCostHistory.update).toHaveBeenCalledWith({
      where: { id: 'h1' },
      data: { unitCost: 8.5 },
    });
    expect(tx.productSupplier.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { unitCost: 5.1, lastCost: 8.5 },
    });
    expect(tx.tenant.update).not.toHaveBeenCalled();
    expect(tx.currencyBaseChange.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 'tenant-1',
          fromCurrency: 'VES',
          toCurrency: 'USD',
          rate: 1 / 922.5637,
          createdBy: 'user-1',
          rateUsages: expect.objectContaining({ eventType: 'REFERENCE_PRICE_RESTORE' }),
        }),
      }),
    );
    expect(result.affectedCounts).toEqual({
      products: 2,
      productCostHistory: 1,
      productSupplier: 1,
    });
  });

  it('refuses to restore reference prices twice', async () => {
    const { prisma, tx } = makePrisma({
      alreadyRestored: true,
      referenceCurrency: 'USD',
      rates: [
        {
          id: 'rate-usd-ves',
          fromCurrency: 'USD',
          toCurrency: 'VES',
          rate: 922.5637,
          date: NOW,
          source: 'sync',
        },
      ],
    });
    const service = new BaseCurrencyChangeService(prisma);

    await expect(
      service.restoreReferenceDenomination(
        'tenant-1',
        { referenceCurrency: 'USD', confirm: true },
        'user-1',
        NOW,
      ),
    ).rejects.toThrow(ConflictException);
    expect(tx.product.update).not.toHaveBeenCalled();
  });
});
