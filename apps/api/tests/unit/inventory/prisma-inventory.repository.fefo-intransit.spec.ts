import { PrismaInventoryRepository } from '../../../src/modules/inventory/infrastructure/prisma-inventory.repository';

describe('PrismaInventoryRepository FEFO & In-Transit', () => {
  it('uses FEFO ordering with null expiration last and FIFO tie-break', async () => {
    const prisma = {
      stockLot: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'lot-early',
            lotNumber: 'L1',
            quantity: 40,
            fefoEnabled: true,
            expirationDate: new Date('2027-01-01'),
          },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const repo = new PrismaInventoryRepository(prisma as any);
    const res = await (repo as any).consumeLotForDispatch(
      prisma,
      { tenantId: 't1', productId: 'p1', warehouseId: 'w1' },
      5,
      35,
    );

    expect(prisma.stockLot.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', productId: 'p1', warehouseId: 'w1', quantity: { gt: 0 } },
      orderBy: [
        { fefoEnabled: 'desc' },
        { expirationDate: { sort: 'asc', nulls: 'last' } },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });
    expect(res).toBeDefined();
  });

  it('computes inTransit correctly in findStockBalances', async () => {
    const prisma = {
      stock: {
        findMany: jest.fn().mockResolvedValue([
          {
            productId: 'p1',
            warehouseId: 'w1',
            quantity: 50,
            committedQuantity: 5,
            product: { id: 'p1', name: 'Prod 1' },
            warehouse: { id: 'w1', name: 'Warehouse 1' },
          },
        ]),
      },
      stockTransfer: {
        findMany: jest.fn().mockResolvedValue([
          {
            tenantId: 't1',
            productId: 'p1',
            toWarehouseId: 'w1',
            status: 'in_transit',
            quantity: 20,
            receivedQuantity: 5,
            shortageQuantity: 2,
          },
        ]),
      },
    };

    const repo = new PrismaInventoryRepository(prisma as any);
    const balances = await repo.findStockBalances('t1');
    expect(balances).toHaveLength(1);
    // 20 quantity - 5 received - 2 shortage = 13 in transit
    expect(balances[0].inTransit).toBe(13);
  });
});
