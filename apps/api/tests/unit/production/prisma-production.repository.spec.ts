import { PrismaProductionRepository } from '../../../src/modules/production/infrastructure/prisma-production.repository';
import {
  ProductionEntryData,
  ProductionEntryKind,
} from '../../../src/modules/production/domain/production-entry.entity';

const makeEntry = (overrides: Partial<ProductionEntryData> = {}): ProductionEntryData => ({
  id: 'entry-1',
  tenantId: 'tenant-1',
  warehouseId: 'warehouse-1',
  kind: ProductionEntryKind.CONSUMPTION,
  status: 'DRAFT',
  notes: null,
  operationKey: null,
  lines: [{ id: 'line-1', productId: 'product-1', quantity: 2, unitCost: 5 }],
  ...overrides,
});

const makeRecord = (entry: ProductionEntryData) => ({
  ...entry,
  postedAt: null,
  postedById: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  lines: entry.lines.map((line) => ({
    ...line,
    tenantId: entry.tenantId,
    entryId: entry.id,
    createdAt: new Date(),
  })),
});

describe('PrismaProductionRepository', () => {
  let prisma: any;
  let repo: PrismaProductionRepository;

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
      warehouse: { findFirst: jest.fn().mockResolvedValue({ id: 'warehouse-1' }) },
      product: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'product-1', inventoryBehavior: 'INPUT', isService: false }]),
      },
      productionEntry: {
        create: jest.fn(async ({ data }) =>
          makeRecord({ ...makeEntry(), ...data, lines: data.lines.create }),
        ),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
      },
      stock: {
        findUnique: jest.fn().mockResolvedValue({ quantity: 10, committedQuantity: 0 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn().mockResolvedValue({}),
      },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
      outboxEvent: { upsert: jest.fn().mockResolvedValue({}) },
    };
    prisma.productionEntry.findFirst.mockImplementation(async ({ where }: any) => {
      if (where?.status) return null;
      return makeRecord(makeEntry({ status: where?.id === 'posted-entry' ? 'POSTED' : 'DRAFT' }));
    });
    prisma.productionEntry.findUniqueOrThrow.mockResolvedValue(
      makeRecord(makeEntry({ status: 'POSTED' })),
    );
    repo = new PrismaProductionRepository(prisma);
  });

  it('creates consumption entries only with INPUT products', async () => {
    await expect(repo.create(makeEntry())).resolves.toMatchObject({
      kind: 'CONSUMPTION',
      status: 'DRAFT',
    });
    expect(prisma.productionEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'DRAFT', kind: 'CONSUMPTION' }),
      }),
    );
  });

  it('rejects consumption lines built with non-input products', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      { id: 'product-1', inventoryBehavior: 'RESALE', isService: false },
    ]);
    await expect(repo.create(makeEntry())).rejects.toThrow(
      'CONSUMPTION lines require INPUT products',
    );
  });

  it('snapshots the current product cost for shrinkage and accepts elaborated products', async () => {
    prisma.product.findMany.mockResolvedValueOnce([
      { id: 'product-1', inventoryBehavior: 'ELABORATED', isService: false, costPrice: 4 },
    ]);
    const entry = makeEntry({
      kind: ProductionEntryKind.SHRINKAGE,
      reasonNote: 'Descartado',
      lines: [{ id: 'line-1', productId: 'product-1', quantity: 1, unitCost: 0 }],
    });

    await expect(repo.create(entry)).resolves.toMatchObject({
      lines: [{ unitCost: 4, costEstimateSource: 'PRODUCT_COST' }],
    });
  });

  it('posts shrinkage with the SHRINKAGE kardex reason', async () => {
    prisma.productionEntry.findFirst.mockImplementation(async ({ where }: any) => {
      if (where?.status) return null;
      return makeRecord(
        makeEntry({ kind: ProductionEntryKind.SHRINKAGE, reasonNote: 'Descartado' }),
      );
    });
    prisma.stock.findUnique
      .mockResolvedValueOnce({ quantity: 10, committedQuantity: 0 })
      .mockResolvedValueOnce({ quantity: 8 });

    await repo.post('tenant-1', 'entry-1');

    expect(prisma.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          reason: 'SHRINKAGE',
          referenceType: 'production_shrinkage',
        }),
      }),
    );
  });

  it('posts a consumption entry with an out movement and an outbox event', async () => {
    prisma.stock.findUnique
      .mockResolvedValueOnce({ quantity: 10, committedQuantity: 0 })
      .mockResolvedValueOnce({ quantity: 8 });

    const result = await repo.post('tenant-1', 'entry-1', 'user-1');

    expect(prisma.productionEntry.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'POSTED' }),
      }),
    );
    expect(prisma.stock.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { quantity: { decrement: 2 } },
      }),
    );
    expect(prisma.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'out',
          referenceType: 'production_consumption',
          referenceId: 'entry-1',
          balanceBefore: 10,
          balanceAfter: 8,
        }),
      }),
    );
    expect(prisma.outboxEvent.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ eventType: 'production.entry.posted' }),
      }),
    );
    expect(result.status).toBe('POSTED');
  });

  it('posts an output entry with an in movement', async () => {
    prisma.productionEntry.findFirst.mockImplementation(async ({ where }: any) => {
      if (where?.status) return null;
      return makeRecord(makeEntry({ kind: ProductionEntryKind.OUTPUT }));
    });
    prisma.stock.findUnique
      .mockResolvedValueOnce({ quantity: 1, committedQuantity: 0 })
      .mockResolvedValueOnce({ quantity: 3 });

    await repo.post('tenant-1', 'entry-1');

    expect(prisma.stock.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { quantity: { increment: 2 } },
      }),
    );
    expect(prisma.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'in', referenceType: 'production_output' }),
      }),
    );
  });

  it('does not post an entry that is already posted', async () => {
    prisma.productionEntry.findFirst.mockImplementation(async ({ where }: any) => {
      if (where?.status) return null;
      return makeRecord(makeEntry({ status: 'POSTED' }));
    });

    await expect(repo.post('tenant-1', 'entry-1')).rejects.toThrow();
    expect(prisma.stockMovement.create).not.toHaveBeenCalled();
  });
});
