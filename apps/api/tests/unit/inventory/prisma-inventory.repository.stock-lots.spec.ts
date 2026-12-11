import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { StockLotQueryDto } from '../../../src/modules/inventory/infrastructure/dto/inventory.dto';
import { PrismaInventoryRepository } from '../../../src/modules/inventory/infrastructure/prisma-inventory.repository';

const IDS = {
  product: '11111111-1111-4111-8111-111111111111',
  warehouse: '22222222-2222-4222-8222-222222222222',
  branch: '33333333-3333-4333-8333-333333333333',
  supplier: '44444444-4444-4444-8444-444444444444',
  order: '55555555-5555-4555-8555-555555555555',
};

function setup() {
  const expiry = new Date('2027-01-20T00:00:00.000Z');
  const prisma = {
    product: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: IDS.product, name: 'Leche', sku: 'LEC-1', baseUnit: 'UND' }]),
    },
    warehouse: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: IDS.warehouse, name: 'Central', code: 'CEN', branchId: IDS.branch },
        ]),
    },
    partner: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: IDS.supplier, legalName: 'Distribuidora', commercialName: 'Distri' },
        ]),
    },
    purchaseOrder: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: IDS.order, document: { documentNumber: 'OC-001' } }]),
    },
    stockLot: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'lot-1',
          tenantId: 't1',
          productId: IDS.product,
          warehouseId: IDS.warehouse,
          lotNumber: 'L-1',
          serialNumber: 'S-1',
          expirationDate: expiry,
          quantity: 8,
          supplierId: IDS.supplier,
          purchaseOrderId: IDS.order,
          purchaseLineId: 'line-1',
          purchaseOperationId: 'op-1',
          unitCost: 12,
          currency: 'USD',
          conversionFactor: 1,
          receivedQuantity: 10,
          createdAt: new Date('2026-11-01T00:00:00.000Z'),
          updatedAt: new Date('2026-11-02T00:00:00.000Z'),
        },
      ]),
      count: jest.fn().mockResolvedValue(1),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    stockMovement: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'mov-1',
          quantity: 2,
          type: 'out',
          lotId: 'lot-1',
          productId: IDS.product,
          warehouseId: IDS.warehouse,
          createdAt: new Date('2026-11-10T00:00:00.000Z'),
          referenceId: null,
          referenceType: null,
          reason: 'SALE',
        },
      ]),
    },
    $transaction: jest.fn().mockImplementation(async (queries) => Promise.all(queries)),
  };
  return { repo: new PrismaInventoryRepository(prisma as any), prisma, expiry };
}

describe('stock lot query repository', () => {
  it('scopes lots to tenant-selected resources and enriches provenance names', async () => {
    const { repo, prisma } = setup();
    jest.useFakeTimers().setSystemTime(new Date('2026-11-28T00:00:00.000Z'));
    try {
      const result = await repo.findAllStockLots('t1', {
        productId: IDS.product,
        branchId: IDS.branch,
        supplierId: IDS.supplier,
        purchaseOrderId: IDS.order,
        page: 2,
        pageSize: 10,
      });
      expect(result).toMatchObject({ total: 1, page: 2, pageSize: 10 });
      expect(result.items[0]).toMatchObject({
        id: 'lot-1',
        expirationStatus: 'ACTIVE',
        supplierName: 'Distri',
        purchaseOrderNumber: 'OC-001',
        product: { id: IDS.product, name: 'Leche' },
        warehouse: { id: IDS.warehouse, name: 'Central' },
      });
      const where = prisma.stockLot.findMany.mock.calls[0][0].where;
      expect(where).toMatchObject({
        tenantId: 't1',
        productId: { in: [IDS.product] },
        warehouseId: { in: [IDS.warehouse] },
        supplierId: IDS.supplier,
        purchaseOrderId: IDS.order,
      });
      expect(prisma.stockLot.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 10,
          take: 10,
          orderBy: [{ expirationDate: 'asc' }, { createdAt: 'asc' }, { id: 'desc' }],
        }),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    ['EXPIRED', { expirationDate: { lt: new Date('2026-11-28T00:00:00.000Z') } }],
    [
      'EXPIRING',
      {
        expirationDate: {
          gte: new Date('2026-11-28T00:00:00.000Z'),
          lte: new Date('2026-12-28T00:00:00.000Z'),
        },
      },
    ],
    ['ACTIVE', { expirationDate: { gt: new Date('2026-12-28T00:00:00.000Z') } }],
    ['NO_EXPIRATION', { expirationDate: null }],
  ])(
    'maps %s expiration status filter to an inclusive date range',
    async (expirationStatus, expected) => {
      const { repo, prisma } = setup();
      jest.useFakeTimers().setSystemTime(new Date('2026-11-28T00:00:00.000Z'));
      try {
        await repo.findAllStockLots('t1', {
          expirationStatus: expirationStatus as any,
          expiringWithinDays: 30,
        });
        expect(prisma.stockLot.findMany.mock.calls[0][0].where).toMatchObject(expected);
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it('derives expired, expiring and no-expiration statuses for display', async () => {
    const { repo, prisma } = setup();
    jest.useFakeTimers().setSystemTime(new Date('2026-11-28T12:00:00.000Z'));
    try {
      prisma.stockLot.findMany.mockResolvedValue([
        {
          id: 'old',
          productId: IDS.product,
          warehouseId: IDS.warehouse,
          expirationDate: new Date('2026-11-01T00:00:00.000Z'),
          quantity: 1,
        },
        {
          id: 'soon',
          productId: IDS.product,
          warehouseId: IDS.warehouse,
          expirationDate: new Date('2026-12-01T00:00:00.000Z'),
          quantity: 1,
        },
        {
          id: 'none',
          productId: IDS.product,
          warehouseId: IDS.warehouse,
          expirationDate: null,
          quantity: 1,
        },
      ]);
      const result = await repo.findAllStockLots('t1');
      expect(result.items.map((item) => [item.id, item.expirationStatus])).toEqual([
        ['old', 'EXPIRED'],
        ['soon', 'EXPIRING'],
        ['none', 'NO_EXPIRATION'],
      ]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('returns a lot detail with its movement history without leaking foreign tenants', async () => {
    const { repo, prisma } = setup();
    prisma.stockLot.findFirst.mockResolvedValue({
      id: 'lot-1',
      productId: IDS.product,
      warehouseId: IDS.warehouse,
      expirationDate: new Date('2026-12-20T00:00:00.000Z'),
      quantity: 8,
    });
    const detail = await repo.findStockLotById('t1', 'lot-1');
    expect(prisma.stockLot.findFirst).toHaveBeenCalledWith({
      where: { id: 'lot-1', tenantId: 't1' },
    });
    expect(detail).toMatchObject({ id: 'lot-1', movements: [{ id: 'mov-1', quantity: 2 }] });
    prisma.stockLot.findFirst.mockResolvedValue(null);
    await expect(repo.findStockLotById('t1', 'foreign')).resolves.toBeNull();
  });

  it.each([
    { page: 0 },
    { pageSize: 501 },
    { expiringWithinDays: 0 },
    { expirationStatus: 'bad' },
    { productId: 'bad' },
  ])('rejects invalid filters before querying: %p', async (filter) => {
    const { repo, prisma } = setup();
    await expect(repo.findAllStockLots('t1', filter as any)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.stockLot.findMany).not.toHaveBeenCalled();
  });
});

describe('stock lot query boundary', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
  const parse = (value: unknown) =>
    pipe.transform(value, { type: 'query', metatype: StockLotQueryDto });

  it('coerces pagination and expiration filters', async () => {
    await expect(
      parse({ page: '2', pageSize: '10', expirationStatus: 'EXPIRING', expiringWithinDays: '45' }),
    ).resolves.toMatchObject({
      page: 2,
      pageSize: 10,
      expirationStatus: 'EXPIRING',
      expiringWithinDays: 45,
    });
  });

  it.each([
    { page: '0' },
    { expirationStatus: 'bad' },
    { expiringWithinDays: '0' },
    { productId: 'bad' },
    { from: '2026-01-01' },
  ])('rejects malformed filters: %p', async (value) => {
    await expect(parse(value)).rejects.toBeInstanceOf(BadRequestException);
  });
});
