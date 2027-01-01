import { PrismaInventoryRepository } from '../../../src/modules/inventory/infrastructure/prisma-inventory.repository';

const IDS = {
  product: '11111111-1111-4111-8111-111111111111',
  warehouse: '22222222-2222-4222-8222-222222222222',
  branch: '33333333-3333-4333-8333-333333333333',
  supplier: '44444444-4444-4444-8444-444444444444',
  order: '55555555-5555-4555-8555-555555555555',
};

function setupFIFO() {
  const expiry = new Date('2027-06-01T00:00:00.000Z');
  let quantity = 13; // initial stock: 8 + 5
  let movements: any[] = [];
  const tx: any = {
    product: {
      findUnique: jest.fn().mockResolvedValue({
        id: IDS.product,
        tenantId: 't1',
        isActive: true,
        valuationMethod: 'FIFO' as const,
      }),
      findFirst: jest.fn().mockResolvedValue({
        id: IDS.product,
        tenantId: 't1',
        isActive: true,
        valuationMethod: 'FIFO' as const,
      }),
    },
    warehouse: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: IDS.warehouse, name: 'Central', code: 'CEN', branchId: IDS.branch },
        ]),
      findFirst: jest.fn().mockResolvedValue({
        id: IDS.warehouse,
        name: 'Central',
        isActive: true,
        branchId: IDS.branch,
      }),
    },
    branch: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: IDS.branch, name: 'Main', tenantId: 't1', isActive: true }),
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
    stock: {
      upsert: jest.fn().mockImplementation(async () => ({ id: 's1', quantity })),
      updateMany: jest.fn().mockImplementation(async ({ where, data }: any) => {
        if (where.productId === IDS.product && where.warehouseId === IDS.warehouse) {
          quantity += Number(data.quantity.increment);
          return { count: 1 };
        }
        return { count: 0 };
      }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        id: 's1',
        productId: IDS.product,
        warehouseId: IDS.warehouse,
        quantity,
        committedQuantity: 0,
      }),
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
        {
          id: 'lot-2',
          tenantId: 't1',
          productId: IDS.product,
          warehouseId: IDS.warehouse,
          lotNumber: 'L-2',
          serialNumber: null,
          expirationDate: null,
          quantity: 5,
          supplierId: IDS.supplier,
          purchaseOrderId: null,
          purchaseLineId: null,
          purchaseOperationId: null,
          unitCost: 15,
          currency: 'USD',
          conversionFactor: 1,
          receivedQuantity: 7,
          createdAt: new Date('2026-12-01T00:00:00.000Z'),
          updatedAt: new Date('2026-11-30T00:00:00.000Z'),
        },
      ]),
      count: jest.fn().mockResolvedValue(2),
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockImplementation(async ({ where, data }: any) => {
        if (where.id === 'lot-1') {
          quantity -= Number(data.quantity.decrement);
          return { count: 1 };
        }
        if (where.id === 'lot-2') {
          quantity -= Number(data.quantity.decrement);
          return { count: 1 };
        }
        return { count: 0 };
      }),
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
      count: jest.fn().mockResolvedValue(1),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => {
        const movement = { id: 'm1', ...data };
        movements.push(movement);
        return movement;
      }),
    },
    product_cost_history: {
      create: jest.fn().mockImplementation(async (_data: any) => {
        // Store the data for test assertions
        return { id: 'cost-1' };
      }),
    },
    $transaction: jest.fn().mockImplementation(async (fn: any) => {
      const before = quantity;
      const length = movements.length;
      try {
        return await fn(tx);
      } catch (error) {
        quantity = before;
        movements.splice(length);
        throw error;
      }
    }),
  };
  return { repo: new PrismaInventoryRepository(tx as any), tx, prisma: tx };
}

function setupWeightedAverage() {
  let quantity = 8;
  let movements: any[] = [];
  const tx: any = {
    product: {
      findUnique: jest.fn().mockResolvedValue({
        id: IDS.product,
        tenantId: 't1',
        isActive: true,
        valuationMethod: 'WEIGHTED_AVERAGE' as const,
      }),
      findFirst: jest.fn().mockResolvedValue({
        id: IDS.product,
        tenantId: 't1',
        isActive: true,
        valuationMethod: 'WEIGHTED_AVERAGE' as const,
      }),
    },
    warehouse: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: IDS.warehouse, name: 'Central', code: 'CEN', branchId: IDS.branch },
        ]),
      findFirst: jest.fn().mockResolvedValue({
        id: IDS.warehouse,
        name: 'Central',
        isActive: true,
        branchId: IDS.branch,
      }),
    },
    branch: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: IDS.branch, name: 'Main', tenantId: 't1', isActive: true }),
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
    stock: {
      upsert: jest.fn().mockImplementation(async () => ({ id: 's1', quantity })),
      updateMany: jest.fn().mockImplementation(async ({ where, data }: any) => {
        if (where.productId === IDS.product && where.warehouseId === IDS.warehouse) {
          quantity += Number(data.quantity.increment);
          return { count: 1 };
        }
        return { count: 0 };
      }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        id: 's1',
        productId: IDS.product,
        warehouseId: IDS.warehouse,
        quantity,
        committedQuantity: 0,
      }),
    },
    stockLot: {
      findMany: jest.fn().mockResolvedValueOnce([
        {
          id: 'lot-1',
          tenantId: 't1',
          productId: IDS.product,
          warehouseId: IDS.warehouse,
          lotNumber: 'L-1',
          serialNumber: 'S-1',
          expirationDate: new Date('2027-06-01T00:00:00.000Z'),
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
          updatedAt: new Date('2026-11-30T00:00:00.000Z'),
        },
      ]),
      count: jest.fn().mockResolvedValue(1),
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    stockMovement: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => {
        const movement = { id: 'm1', ...data };
        movements.push(movement);
        return movement;
      }),
    },
    product_cost_history: {
      create: jest.fn().mockImplementation(async (_data: any) => {
        // Store the data for test assertions
        return { id: 'cost-1' };
      }),
    },
    $transaction: jest.fn().mockImplementation(async (fn: any) => {
      const before = quantity;
      const length = movements.length;
      try {
        return await fn(tx);
      } catch (error) {
        quantity = before;
        movements.splice(length);
        throw error;
      }
    }),
  };
  return { repo: new PrismaInventoryRepository(tx as any), tx, prisma: tx };
}

describe('FIFO lot valuation', () => {
  describe('FIFO lot ordering (oldest first)', () => {
    it('consumes from oldest lot first when dispatching quantity across multiple lots', async () => {
      const { repo, tx: fifoTx } = setupFIFO();
      jest.useFakeTimers().setSystemTime(new Date('2027-06-15T00:00:00.000Z'));
      try {
        const input = {
          tenantId: 't1',
          productId: IDS.product,
          warehouseId: IDS.warehouse,
          type: 'out' as const,
          quantity: 10,
          userId: 'u1',
          operationId: 'fifo-test-1',
          referenceId: 'inv-100',
        };
        await repo.adjustStockAtomic(input);
        // Should have consumed from lot-1 (8 units) and lot-2 (2 units)
        expect(fifoTx.stockLot.updateMany).toHaveBeenCalledTimes(2);
        // First call should be for the oldest lot (lot-1)
        expect(fifoTx.stockLot.updateMany.mock.calls[0][0].where.id).toBe('lot-1');
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('cost roll-up across multiple lots', () => {
    it('calculates correct weighted average cost when consuming from multiple lots', async () => {
      const { repo, tx: fifoTx } = setupFIFO();
      jest.useFakeTimers().setSystemTime(new Date('2027-06-15T00:00:00.000Z'));
      try {
        const input = {
          tenantId: 't1',
          productId: IDS.product,
          warehouseId: IDS.warehouse,
          type: 'out' as const,
          quantity: 10,
          userId: 'u1',
          operationId: 'fifo-rollup-test',
          referenceId: 'inv-300',
        };
        await repo.adjustStockAtomic(input);
        // weighted avg: (8*12 + 2*15) / 10 = 12.6
        // lastCost: 15 (from the last lot consumed)
        // Prisma create takes { data: { ... } } format
        // Check that product_cost_history.create was called with data containing the expected fields
        const createCalls = fifoTx.product_cost_history.create.mock.calls;
        expect(createCalls.length).toBe(1);
        const callArg = createCalls[0][0];
        // Prisma create takes { data: { ... } } format
        expect(callArg.data).toBeDefined();
        // Compare Decimal values - they may be Prisma.Decimal objects or strings
        const unitCost = callArg.data.unitCost;
        const averageCost = callArg.data.averageCost;
        const lastCost = callArg.data.lastCost;
        // Use string conversion for Decimal comparison
        expect(String(unitCost)).toBe('12.6');
        expect(String(averageCost)).toBe('12.6');
        expect(String(lastCost)).toBe('15');
        expect(callArg.data.valuationMethod).toBe('FIFO');
        expect(callArg.data.warehouseId).toBe(IDS.warehouse);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('ProductCostHistory FIFO entry with warehouseId', () => {
    it('includes warehouseId in the ProductCostHistory entry', async () => {
      const { repo, tx: fifoTx } = setupFIFO();
      jest.useFakeTimers().setSystemTime(new Date('2027-06-15T00:00:00.000Z'));
      try {
        const input = {
          tenantId: 't1',
          productId: IDS.product,
          warehouseId: IDS.warehouse,
          type: 'out' as const,
          quantity: 10,
          userId: 'u1',
          operationId: 'fifo-warehouse-test',
          referenceId: 'inv-400',
        };
        await repo.adjustStockAtomic(input);
        const createCalls = fifoTx.product_cost_history.create.mock.calls;
        expect(createCalls.length).toBe(1);
        const callArg = createCalls[0][0];
        // Prisma create takes { data: { ... } } format
        expect(callArg.data).toBeDefined();
        expect(callArg.data.warehouseId).toBe(IDS.warehouse);
        expect(callArg.data.valuationMethod).toBe('FIFO');
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('no-op/legacy behavior for WEIGHTED_AVERAGE', () => {
    it('does not create ProductCostHistory entry for WEIGHTED_AVERAGE valuation', async () => {
      const { repo, tx: waTx } = setupWeightedAverage();
      const input = {
        tenantId: 't1',
        productId: IDS.product,
        warehouseId: IDS.warehouse,
        type: 'out' as const,
        quantity: 8,
        userId: 'u1',
        operationId: 'wa-legacy-test',
        referenceId: 'inv-500',
      };
      await repo.adjustStockAtomic(input);
      // ProductCostHistory should NOT be created for WEIGHTED_AVERAGE
      expect(waTx.product_cost_history.create).not.toHaveBeenCalled();
    });

    it('falls back to existing behavior when no lots have unitCost', async () => {
      const { repo, tx: waTx } = setupWeightedAverage();
      jest.useFakeTimers().setSystemTime(new Date('2027-06-15T00:00:00.000Z'));
      try {
        // Mock ALL stockLot.findMany calls to return lots WITHOUT unitCost
        // The code first finds lots with unitCost: { not: null } - these will be excluded
        // Then falls back to applyLotDelta which checks quantity > 0
        waTx.stockLot.findMany.mockResolvedValue([
          {
            id: 'lot-1',
            tenantId: 't1',
            productId: IDS.product,
            warehouseId: IDS.warehouse,
            lotNumber: 'L-1',
            quantity: 10,
            unitCost: null, // No unitCost - should fall back
            currency: 'USD',
            createdAt: new Date('2026-11-01T00:00:00.000Z'),
          },
        ]);
        const input = {
          tenantId: 't1',
          productId: IDS.product,
          warehouseId: IDS.warehouse,
          type: 'out' as const,
          quantity: 5,
          userId: 'u1',
          operationId: 'no-cost-fallback-test',
          referenceId: 'inv-600',
        };
        await repo.adjustStockAtomic(input);
        // Should fall back to existing behavior (no ProductCostHistory creation)
        expect(waTx.product_cost_history.create).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
