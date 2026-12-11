import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaPriceListRepository } from '../../../src/modules/purchasing/infrastructure/prisma-price-list.repository';

describe('PrismaPriceListRepository revisions', () => {
  let prisma: any;
  let tx: any;
  let repo: PrismaPriceListRepository;

  const listRow = {
    id: 'list-1',
    tenantId: 'tenant-1',
    name: 'Anual',
    type: 'purchase',
    vendorId: 'v1',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };
  const revisionRow = {
    id: 'rev-1',
    tenantId: 'tenant-1',
    priceListId: 'list-1',
    revisionNumber: 1,
    currency: 'USD',
    validFrom: null,
    validTo: null,
    isActive: true,
    supersedesId: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    createdById: null,
    items: [],
  };
  const itemRow = {
    id: 'item-1',
    tenantId: 'tenant-1',
    revisionId: 'rev-1',
    productId: 'p1',
    unitPrice: 120,
    purchaseUnit: 'Caja',
    conversionFactor: 12,
    minQuantity: 1,
    baseUnitCost: 10,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };

  beforeEach(() => {
    tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      priceList: {
        create: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(listRow),
        findMany: jest.fn().mockResolvedValue([]),
      },
      priceRevision: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      priceRevisionItem: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
    };
    prisma = {
      ...tx,
      $transaction: jest.fn((callback: any) => callback(tx)),
      partner: { findMany: jest.fn().mockResolvedValue([{ id: 'v1', legalName: 'Proveedor 1' }]) },
      product: { findFirst: jest.fn().mockResolvedValue({ id: 'p1', tenantId: 'tenant-1' }) },
    };
    repo = new PrismaPriceListRepository(prisma);
  });

  it('creates the identity and its first revision atomically', async () => {
    tx.priceList.create.mockResolvedValue({ ...listRow, revisions: [revisionRow] });

    const result = await repo.create({
      tenantId: 'tenant-1',
      name: 'Anual',
      currency: 'USD',
      vendorId: 'v1',
      isActive: true,
      createdById: 'user-1',
    });

    expect(tx.priceList.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: 'Anual', vendorId: 'v1' }),
      }),
    );
    expect(tx.priceRevision.create).not.toHaveBeenCalled();
    expect(tx.priceList.create.mock.calls[0][0].data.revisions.create).toEqual(
      expect.objectContaining({
        tenantId: 'tenant-1',
        currency: 'USD',
        revisionNumber: 1,
        isActive: true,
        createdById: 'user-1',
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({ revisionId: 'rev-1', revisionNumber: 1, currency: 'USD' }),
    );
  });

  it('deactivates other active lists by appending revisions instead of updating them', async () => {
    const otherRevision = {
      ...revisionRow,
      id: 'rev-other',
      priceListId: 'list-2',
      items: [itemRow],
    };
    tx.priceRevision.findMany.mockResolvedValue([otherRevision]);
    tx.priceList.create.mockResolvedValue({ ...listRow, revisions: [revisionRow] });
    tx.priceRevision.create.mockResolvedValue({
      ...otherRevision,
      id: 'rev-other-2',
      isActive: false,
    });

    await repo.create({
      tenantId: 'tenant-1',
      name: 'Anual',
      currency: 'USD',
      vendorId: 'v1',
      isActive: true,
    });

    expect(tx.priceRevision.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ isActive: true, supersededBy: null, currency: 'USD' }),
      }),
    );
    expect(tx.priceRevision.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          priceListId: 'list-2',
          supersedesId: 'rev-other',
          isActive: false,
          revisionNumber: 2,
        }),
      }),
    );
    expect(tx.priceRevision.update).toBeUndefined();
    expect(tx.priceRevision.updateMany).toBeUndefined();
  });

  it('appends a revision when adding an item', async () => {
    tx.priceRevision.findFirst.mockResolvedValue(revisionRow);
    tx.priceRevision.create.mockResolvedValue({
      ...revisionRow,
      id: 'rev-2',
      revisionNumber: 2,
      supersedesId: 'rev-1',
      items: [itemRow],
    });

    const result = await repo.addItem('tenant-1', {
      priceListId: 'list-1',
      productId: 'p1',
      unitPrice: 120,
      purchaseUnit: 'Caja',
      conversionFactor: 12,
      minQuantity: 1,
      baseUnitCost: 10,
      createdById: 'user-1',
    });

    expect(tx.priceRevision.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ revisionNumber: 2, supersedesId: 'rev-1' }),
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({ id: 'item-1', baseUnitCost: 10, purchaseUnit: 'Caja' }),
    );
  });

  it('rejects an item from another price list or an old revision', async () => {
    tx.priceRevision.findFirst.mockResolvedValue({ ...revisionRow, items: [itemRow] });

    await expect(
      repo.updateItem('tenant-1', {
        priceListId: 'list-2',
        itemId: 'item-1',
        unitPrice: 100,
        purchaseUnit: 'Caja',
        conversionFactor: 12,
        baseUnitCost: 10 / 1.2,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('derives historical validTo from the successor validFrom', async () => {
    const successorStart = new Date('2026-06-01T00:00:00Z');
    prisma.priceRevision.findMany.mockResolvedValue([
      {
        ...revisionRow,
        validTo: new Date('2026-12-31T00:00:00Z'),
        supersededBy: { validFrom: successorStart },
      },
    ]);

    const result = await repo.findRevisions('tenant-1', 'list-1');

    expect(result[0].validTo).toEqual(successorStart);
  });

  it('resolves prices with the base unit cost from the active revision', async () => {
    prisma.priceRevision.findFirst.mockResolvedValue({
      ...revisionRow,
      priceList: listRow,
      items: [itemRow],
    });

    const result = await repo.resolvePrices('tenant-1', 'v1', ['p1'], 'USD', new Date());

    expect(result).toEqual([
      expect.objectContaining({
        productId: 'p1',
        unitPrice: 120,
        baseUnitCost: 10,
        purchaseUnit: 'Caja',
        conversionFactor: 12,
        revisionId: 'rev-1',
        priceListId: 'list-1',
      }),
    ]);
  });
});
