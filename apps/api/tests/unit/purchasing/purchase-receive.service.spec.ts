import { Prisma } from '@prisma/client';

import { PurchaseOrderService } from '../../../src/modules/purchasing/application/purchase-order.service';
import { PrismaPurchasingRepository } from '../../../src/modules/purchasing/infrastructure/prisma-purchasing.repository';

const context = { tenantId: 't1', userId: 'u1' };
const op1 = 'f47a322a-e15a-41c9-bab4-688774d9aa65';
const op2 = '58df76dd-8543-44ac-bd27-f6a4bf71a8f1';

function harness() {
  let order: any = {
    id: 'po-1',
    documentId: 'doc-1',
    tenantId: 't1',
    vendorId: 'v1',
    status: 'approved',
    subtotal: 0,
    taxAmount: 0,
    total: 0,
    currency: 'VES',
  };
  let lines: any[] = [
    {
      id: 'l1',
      productId: 'p1',
      warehouseId: 'w1',
      quantity: new Prisma.Decimal(5),
      receivedQuantity: null,
      damagedQuantity: new Prisma.Decimal(0),
      unitPrice: new Prisma.Decimal(12),
    },
    {
      id: 'l2',
      productId: 'p2',
      warehouseId: 'w1',
      quantity: new Prisma.Decimal(4),
      receivedQuantity: null,
      damagedQuantity: new Prisma.Decimal(0),
      unitPrice: new Prisma.Decimal(20),
    },
  ];
  let events = new Map<string, any>();
  let outbox = new Map<string, any>();
  let movements = new Map<string, any>();
  let costHistory: any[] = [];
  let productCost = 10;
  let conversionFactor = 1;
  let stocks = new Map<string, any>([
    ['p1:w1', { productId: 'p1', warehouseId: 'w1', quantity: 2 }],
    ['p2:w1', { productId: 'p2', warehouseId: 'w1', quantity: 0 }],
  ]);

  const tx: any = {
    $queryRaw: jest.fn(async (strings: any, ...values: any[]) => {
      const sql = Array.isArray(strings) ? strings.join('?') : String(strings);
      if (sql.includes('FROM purchase_orders'))
        return values[1] === order.tenantId ? [{ id: order.id }] : [];
      if (sql.includes('FROM document_lines')) return lines.map((line) => ({ id: line.id }));
      if (sql.includes('SELECT id FROM stock WHERE')) {
        const [productId, warehouseId] = values;
        return stocks.has(`${productId}:${warehouseId}`)
          ? [{ id: `${productId}:${warehouseId}` }]
          : [];
      }
      if (sql.includes('FROM stock s')) {
        const [productId, tenantId] = values;
        return tenantId === 't1'
          ? Array.from(stocks.values())
              .filter((stock) => stock.productId === productId)
              .map((stock) => ({ quantity: stock.quantity }))
          : [];
      }
      if (sql.includes('FROM products')) return values[1] === 't1' ? [{ id: values[0] }] : [];
      return [];
    }),
    purchaseOrder: {
      findUniqueOrThrow: jest.fn(async () => ({ ...order })),
      update: jest.fn(async ({ data }) => {
        order = { ...order, ...data };
        return { ...order };
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        if (where.status !== order.status || where.tenantId !== order.tenantId) return { count: 0 };
        order = { ...order, ...data };
        return { count: 1 };
      }),
    },
    documentLine: {
      findMany: jest.fn(async () => lines.map((line) => ({ ...line }))),
      updateMany: jest.fn(async ({ where, data }) => {
        const line = lines.find((candidate) => candidate.id === where.id);
        if (
          !line ||
          !(line.receivedQuantity === null
            ? where.receivedQuantity === null
            : line.receivedQuantity.eq(where.receivedQuantity))
        )
          return { count: 0 };
        line.receivedQuantity =
          typeof data.receivedQuantity === 'number'
            ? new Prisma.Decimal(data.receivedQuantity)
            : line.receivedQuantity.plus(data.receivedQuantity.increment);
        line.damagedQuantity = new Prisma.Decimal(line.damagedQuantity ?? 0).plus(
          data.damagedQuantity.increment,
        );
        return { count: 1 };
      }),
    },
    documentEvent: {
      findUnique: jest.fn(async ({ where }) => events.get(where.id) ?? null),
      create: jest.fn(async ({ data }) => {
        events.set(data.id, data);
        return data;
      }),
    },
    outboxEvent: {
      create: jest.fn(async ({ data }) => {
        outbox.set(data.dedupeKey, data);
        return data;
      }),
    },
    product: {
      findFirst: jest.fn(async () => ({ id: 'p1', costPrice: productCost })),
      findUniqueOrThrow: jest.fn(async () => ({ costPrice: productCost, conversionFactor })),
      update: jest.fn(async ({ where, data }) => {
        productCost = data.costPrice;
        return { id: where.id, costPrice: productCost };
      }),
    },
    productCostHistory: {
      create: jest.fn(async ({ data }) => {
        costHistory.push(data);
        return data;
      }),
    },
    stockMovement: {
      findUnique: jest.fn(async ({ where }) => movements.get(where.operationKey) ?? null),
      create: jest.fn(async ({ data }) => {
        movements.set(data.operationKey, data);
        return data;
      }),
    },
    stock: {
      upsert: jest.fn(async ({ where, create }) => {
        const key = `${where.productId_warehouseId.productId}:${where.productId_warehouseId.warehouseId}`;
        if (!stocks.has(key)) stocks.set(key, { ...create });
        return stocks.get(key);
      }),
      findUniqueOrThrow: jest.fn(async ({ where }) => {
        const key = `${where.productId_warehouseId.productId}:${where.productId_warehouseId.warehouseId}`;
        return stocks.get(key);
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        const key = `${where.productId}:${where.warehouseId}`;
        const stock = stocks.get(key);
        if (!stock) return { count: 0 };
        stock.quantity += data.quantity.increment;
        return { count: 1 };
      }),
    },
    warehouse: { findFirst: jest.fn(async () => ({ id: 'w1' })) },
  };

  const inventory = {
    adjustStockInTransaction: jest.fn(async (_tx, data) => {
      const operationKey = JSON.stringify([data.tenantId, data.operationId]);
      const existing = await tx.stockMovement.findUnique({ where: { operationKey } });
      if (existing) return existing;
      const where = { productId: data.productId, warehouseId: data.warehouseId };
      await tx.stock.upsert({
        where: { productId_warehouseId: where },
        create: { ...where, quantity: 0 },
      });
      await tx.stock.updateMany({ where, data: { quantity: { increment: data.quantity } } });
      const _stock = await tx.stock.findUniqueOrThrow({ where: { productId_warehouseId: where } });
      return tx.stockMovement.create({
        data: {
          ...where,
          operationKey,
          type: data.type,
          quantity: data.quantity,
          referenceType: data.referenceType,
          referenceId: data.referenceId,
        },
      });
    }),
  };

  const prisma: any = {
    purchaseOrder: { findUnique: jest.fn(async () => ({ ...order })) },
    partner: { findMany: jest.fn(async () => []) },
    vendor: { findMany: jest.fn(async () => []) },
    $transaction: jest.fn(async (fn) => {
      const before = {
        order: { ...order },
        lines: lines.map((line) => ({ ...line })),
        events: new Map(events),
        outbox: new Map(outbox),
        movements: new Map(movements),
        costHistory: [...costHistory],
        productCost,
        stocks: new Map(stocks),
      };
      try {
        return await fn(tx);
      } catch (error) {
        order = before.order;
        lines = before.lines;
        events = before.events;
        outbox = before.outbox;
        movements = before.movements;
        costHistory = before.costHistory;
        productCost = before.productCost;
        stocks = before.stocks;
        throw error;
      }
    }),
  };

  const repo = new PrismaPurchasingRepository(prisma as any, inventory as any);
  const emitter = { emit: jest.fn(), emitAsync: jest.fn().mockResolvedValue([]) };
  const idempotency = {
    claim: jest.fn().mockResolvedValue({ replay: false, resultRef: null }),
    complete: jest.fn().mockResolvedValue(undefined),
    release: jest.fn().mockResolvedValue(undefined),
  };
  const service = new PurchaseOrderService(
    repo,
    emitter as any,
    {} as any,
    prisma as any,
    {} as any,
    {} as any,
    {} as any,
    idempotency as any,
  );
  return {
    repo,
    service,
    tx,
    prisma,
    emitter,
    inventory,
    idempotency,
    order: () => order,
    lines: () => lines,
    events: () => events,
    outbox: () => outbox,
    movements: () => movements,
    costHistory: () => costHistory,
    productCost: () => productCost,
    stocks: () => stocks,
    setConversionFactor: (value: number) => {
      conversionFactor = value;
    },
  };
}

describe('Atomic purchase receipts (service + actual repository)', () => {
  it('replays an idempotent receipt without applying lines twice', async () => {
    const h = harness();
    h.idempotency.claim.mockResolvedValue({
      replay: true,
      resultRef: JSON.stringify({ id: 'po-1' }),
    });

    expect(
      await h.service.receive(
        'po-1',
        {
          operationId: op1,
          lines: [{ lineId: 'l1', quantity: 3 }],
        },
        context,
      ),
    ).toEqual({ id: 'po-1' });
    expect(h.lines()[0].receivedQuantity).toBeNull();
  });

  it('completes the receipt idempotency claim with the order id', async () => {
    const h = harness();
    await h.service.receive(
      'po-1',
      {
        operationId: op1,
        lines: [{ lineId: 'l1', quantity: 3 }],
      },
      context,
    );

    expect(h.idempotency.claim).toHaveBeenCalledWith(
      expect.objectContaining({
        operationType: 'purchasing.receipt',
        operationId: op1,
      }),
    );
    expect(h.idempotency.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        operationId: op1,
      }),
      expect.stringContaining('"id":"po-1"'),
    );
  });

  it('receives deltas, locks in order, updates CPP and writes the outbox in the receipt transaction', async () => {
    const h = harness();
    await h.service.receive(
      'po-1',
      { operationId: op1, lines: [{ lineId: 'l1', quantity: 3 }] },
      context,
    );
    expect(h.lines()[0].receivedQuantity.toNumber()).toBe(3);
    expect(h.lines()[1].receivedQuantity).toBeNull();
    expect(h.order().status).toBe('partial');
    expect(h.productCost()).toBeCloseTo(11.2);
    expect(h.costHistory()[0]).toMatchObject({ tenantId: 't1', productId: 'p1', referenceId: op1 });
    expect(h.outbox().get(`purchase-receipt:${op1}`)).toMatchObject({
      dedupeKey: `purchase-receipt:${op1}`,
      eventType: 'document.received',
      aggregateId: 'po-1',
    });
    expect(h.emitter.emitAsync).not.toHaveBeenCalled();
    expect(h.inventory.adjustStockInTransaction).toHaveBeenCalledWith(
      h.tx,
      expect.objectContaining({
        productId: 'p1',
        warehouseId: 'w1',
        type: 'in',
        quantity: 3,
        operationId: `purchase-receipt:${op1}:l1`,
      }),
    );
    const sql: string[] = h.tx.$queryRaw.mock.calls.map((call: any[]) =>
      Array.isArray(call[0]) ? call[0].join('?') : String(call[0]),
    );
    const orderIndex = sql.findIndex((query: string) => query.includes('FROM purchase_orders'));
    const lineIndex = sql.findIndex((query: string) => query.includes('FROM document_lines'));
    const stockIndex = sql.findIndex((query: string) =>
      query.includes('SELECT id FROM stock WHERE'),
    );
    expect(orderIndex).toBeLessThan(lineIndex);
    expect(lineIndex).toBeLessThan(stockIndex);
  });

  it('averages the invoice cost in the base unit before updating CPP', async () => {
    const h = harness();
    h.setConversionFactor(12);
    await h.service.receive(
      'po-1',
      { operationId: op2, lines: [{ lineId: 'l1', quantity: 1 }] },
      context,
    );
    expect(h.productCost()).toBeCloseTo(2.29, 2);
    expect(h.costHistory()[0]).toMatchObject({ averageCost: 2.29, lastCost: 1 });
  });

  it('records stock and lot quantities in the base unit when a purchase unit has a conversion factor', async () => {
    const h = harness();
    h.setConversionFactor(12);
    await h.service.receive(
      'po-1',
      { operationId: op2, lines: [{ lineId: 'l1', quantity: 1, lotNumber: 'L-BOX' }] },
      context,
    );

    expect(h.inventory.adjustStockInTransaction).toHaveBeenCalledWith(
      h.tx,
      expect.objectContaining({
        quantity: 12,
        lotNumber: 'L-BOX',
        lotProvenance: expect.objectContaining({
          conversionFactor: 12,
          receivedQuantity: 1,
          unitCost: 12,
        }),
      }),
    );
  });

  it('creates a tracked lot with receipt provenance for each received line', async () => {
    const h = harness();
    await h.service.receive(
      'po-1',
      {
        operationId: op1,
        lines: [
          {
            lineId: 'l1',
            quantity: 3,
            lotNumber: 'L-100',
            serialNumber: 'SN-1',
            expirationDate: '2027-06-30',
          },
        ],
      },
      context,
    );

    expect(h.inventory.adjustStockInTransaction).toHaveBeenCalledWith(
      h.tx,
      expect.objectContaining({
        lotNumber: 'L-100',
        serialNumber: 'SN-1',
        expirationDate: new Date('2027-06-30').toISOString(),
        lotProvenance: expect.objectContaining({
          supplierId: 'v1',
          purchaseOrderId: 'po-1',
          purchaseLineId: 'l1',
          purchaseOperationId: op1,
          unitCost: 12,
          currency: 'VES',
          conversionFactor: 1,
          receivedQuantity: 3,
        }),
      }),
    );
    expect(h.events().get(op1).payload.event.metadata.lines[0]).toMatchObject({
      lotNumber: 'L-100',
      serialNumber: 'SN-1',
      expirationDate: new Date('2027-06-30').toISOString(),
    });
  });

  it('generates a deterministic lot number when the receipt omits lot metadata', async () => {
    const h = harness();
    await h.service.receive(
      'po-1',
      { operationId: op1, lines: [{ lineId: 'l1', quantity: 2 }] },
      context,
    );
    expect(h.inventory.adjustStockInTransaction).toHaveBeenCalledWith(
      h.tx,
      expect.objectContaining({
        lotNumber: `RECV-${op1}-l1`,
      }),
    );
  });

  it('rejects replaying an operation with different lot metadata', async () => {
    const h = harness();
    await h.service.receive(
      'po-1',
      { operationId: op1, lines: [{ lineId: 'l1', quantity: 2, lotNumber: 'L-1' }] },
      context,
    );
    await expect(
      h.service.receive(
        'po-1',
        { operationId: op1, lines: [{ lineId: 'l1', quantity: 2, lotNumber: 'L-2' }] },
        context,
      ),
    ).rejects.toThrow('different receipt');
  });

  it('persists the dispatch guide in receipt event and outbox metadata', async () => {
    const h = harness();
    const dispatchGuide = {
      type: 'guide',
      number: 'G-001',
      country: 'VE',
      issuedAt: '2026-01-15T00:00:00.000Z',
      note: 'Entrega parcial',
    };
    const dto = { operationId: op1, lines: [{ lineId: 'l1', quantity: 3 }], dispatchGuide } as any;
    await h.service.receive('po-1', dto, context);

    expect(h.events().get(op1).payload.event.metadata.dispatchGuide).toEqual(dispatchGuide);
    expect(h.outbox().get(`purchase-receipt:${op1}`).payload.event.metadata.dispatchGuide).toEqual(
      dispatchGuide,
    );

    await h.service.receive('po-1', dto, context);
    expect(h.events().size).toBe(1);
    expect(h.outbox().size).toBe(1);
  });

  it('rejects replaying an operation with a different dispatch guide', async () => {
    const h = harness();
    await h.service.receive(
      'po-1',
      {
        operationId: op1,
        lines: [{ lineId: 'l1', quantity: 3 }],
        dispatchGuide: { type: 'guide', number: 'G-001' },
      } as any,
      context,
    );
    await expect(
      h.service.receive(
        'po-1',
        {
          operationId: op1,
          lines: [{ lineId: 'l1', quantity: 3 }],
          dispatchGuide: { type: 'guide', number: 'G-002' },
        } as any,
        context,
      ),
    ).rejects.toThrow('different receipt');
  });

  it('persists the dispatch guide when completing a partial receipt', async () => {
    const h = harness();
    h.order().status = 'partial';
    const dispatchGuide = { type: 'invoice', number: 'F-002', country: 'VE' };
    await h.service.completeReceive('po-1', { operationId: op2, dispatchGuide } as any, context);
    expect(h.events().get(op2).payload.event.metadata.dispatchGuide).toEqual({
      type: 'invoice',
      number: 'F-002',
      country: 'VE',
      issuedAt: null,
      note: null,
    });
  });

  it('replays a persisted operation without incrementing or republishing', async () => {
    const h = harness();
    const dto = {
      operationId: op1,
      lines: [
        { lineId: 'l1', quantity: 5 },
        { lineId: 'l2', quantity: 4 },
      ],
    };
    await h.service.receive('po-1', dto, context);
    await h.service.receive('po-1', dto, context);
    expect(h.order().status).toBe('received');
    expect(h.tx.documentLine.updateMany).toHaveBeenCalledTimes(2);
    expect(h.events().size).toBe(1);
    expect(h.outbox().size).toBe(1);
    expect(h.inventory.adjustStockInTransaction).toHaveBeenCalledTimes(2);
    expect(h.emitter.emitAsync).not.toHaveBeenCalled();
  });

  it('excludes damaged units from stock and CPP while keeping them as received', async () => {
    const h = harness();
    await h.service.receive(
      'po-1',
      {
        operationId: op1,
        lines: [{ lineId: 'l1', quantity: 3, damagedQuantity: 1, unitCost: 14 }],
      },
      context,
    );
    expect(h.lines()[0].receivedQuantity.toNumber()).toBe(3);
    expect(h.lines()[0].damagedQuantity.toNumber()).toBe(1);
    expect(h.inventory.adjustStockInTransaction).toHaveBeenCalledWith(
      h.tx,
      expect.objectContaining({ quantity: 2 }),
    );
    expect(h.productCost()).toBeCloseTo(12);
    const event = h.events().get(op1).payload.event;
    expect(event.metadata.lines[0]).toMatchObject({
      quantity: 3,
      damagedQuantity: 1,
      netQuantity: 2,
      unitCost: 14,
    });
  });

  it('receives an in-transit order', async () => {
    const h = harness();
    h.order().status = 'in_transit';
    await expect(
      h.service.receive(
        'po-1',
        { operationId: op1, lines: [{ lineId: 'l1', quantity: 1 }] },
        context,
      ),
    ).resolves.toMatchObject({ status: 'partial' });
  });

  it('marks an approved order as in transit with a conditional write', async () => {
    const h = harness();
    await h.service.markInTransit('po-1', 't1');
    expect(h.order().status).toBe('in_transit');
    expect(h.tx.purchaseOrder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'po-1', tenantId: 't1', status: 'approved' },
        data: { status: 'in_transit' },
      }),
    );
    await expect(h.service.markInTransit('po-1', 't1')).rejects.toThrow('Only approved');
  });

  it('returns an unconfirmed error after outbox persistence failure and replays the saved batch', async () => {
    const h = harness();
    const dto = { operationId: op1, lines: [{ lineId: 'l1', quantity: 3 }] };
    h.tx.outboxEvent.create.mockRejectedValueOnce(new Error('outbox unavailable'));
    await expect(h.service.receive('po-1', dto, context)).rejects.toThrow('outbox unavailable');
    expect(h.lines()[0].receivedQuantity).toBeNull();
    expect(h.productCost()).toBe(10);
    h.tx.documentLine.updateMany.mockClear();
    await h.service.receive('po-1', dto, context);
    expect(h.tx.documentLine.updateMany).toHaveBeenCalledTimes(1);
    expect(h.outbox().size).toBe(1);
  });

  it('rejects reuse of an operation ID with different quantities', async () => {
    const h = harness();
    await h.service.receive(
      'po-1',
      { operationId: op1, lines: [{ lineId: 'l1', quantity: 3 }] },
      context,
    );
    await expect(
      h.service.receive(
        'po-1',
        { operationId: op1, lines: [{ lineId: 'l1', quantity: 2 }] },
        context,
      ),
    ).rejects.toThrow('different receipt');
    expect(h.lines()[0].receivedQuantity.toNumber()).toBe(3);
  });

  it('completes all remaining counts without immediate event dispatch', async () => {
    const h = harness();
    await h.service.receive(
      'po-1',
      { operationId: op1, lines: [{ lineId: 'l1', quantity: 3 }] },
      context,
    );
    await h.service.completeReceive('po-1', { operationId: op2 }, context);
    expect(h.order()).toMatchObject({ status: 'received', receivedAt: expect.any(Date) });
    expect(h.lines().map((line) => line.receivedQuantity.toNumber())).toEqual([5, 4]);
    expect(
      h
        .events()
        .get(op2)
        .payload.event.metadata.lines.map((line: any) => line.quantity),
    ).toEqual([2, 4]);
    expect(h.emitter.emitAsync).not.toHaveBeenCalled();
    await h.service.completeReceive('po-1', { operationId: op2 }, context);
    expect(h.tx.documentLine.updateMany).toHaveBeenCalledTimes(3);
  });

  it.each(['pending', 'draft', 'received', 'cancelled'])(
    'rejects %s orders without writes',
    async (status) => {
      const h = harness();
      h.order().status = status;
      await expect(
        h.service.receive(
          'po-1',
          { operationId: op1, lines: [{ lineId: 'l1', quantity: 1 }] },
          context,
        ),
      ).rejects.toThrow('Only approved');
      expect(h.tx.documentLine.updateMany).not.toHaveBeenCalled();
      expect(h.outbox().size).toBe(0);
    },
  );

  it('rejects effective-tenant mismatch without any writes', async () => {
    const h = harness();
    await expect(
      h.service.receive(
        'po-1',
        { operationId: op1, lines: [{ lineId: 'l1', quantity: 1 }] },
        { ...context, tenantId: 'other' },
      ),
    ).rejects.toThrow('not found');
    expect(h.tx.documentLine.findMany).not.toHaveBeenCalled();
  });

  it.each(['product', 'warehouse'])('rejects foreign/inactive %s', async (resource) => {
    const h = harness();
    h.tx[resource as 'product' | 'warehouse'].findFirst.mockResolvedValueOnce(null as any);
    await expect(
      h.service.receive(
        'po-1',
        { operationId: op1, lines: [{ lineId: 'l1', quantity: 1 }] },
        context,
      ),
    ).rejects.toThrow('effective tenant');
    expect(h.tx.documentLine.updateMany).not.toHaveBeenCalled();
    expect(h.tx[resource as 'product' | 'warehouse'].findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: 't1', isActive: true }),
      }),
    );
  });

  it('rolls back an earlier line when a later line exceeds remaining quantity', async () => {
    const h = harness();
    await expect(
      h.service.receive(
        'po-1',
        {
          operationId: op1,
          lines: [
            { lineId: 'l1', quantity: 3 },
            { lineId: 'l2', quantity: 5 },
          ],
        },
        context,
      ),
    ).rejects.toThrow('unreceived');
    expect(h.lines().map((line) => line.receivedQuantity)).toEqual([null, null]);
    expect(h.order().status).toBe('approved');
    expect(h.events().size).toBe(0);
    expect(h.outbox().size).toBe(0);
  });

  it('rolls back a conditional-write conflict', async () => {
    const h = harness();
    h.tx.documentLine.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      h.service.receive(
        'po-1',
        { operationId: op1, lines: [{ lineId: 'l1', quantity: 1 }] },
        context,
      ),
    ).rejects.toThrow('changed');
    expect(h.order().status).toBe('approved');
    expect(h.events().size).toBe(0);
    expect(h.productCost()).toBe(10);
  });

  it('rolls back counts, cost and status if outbox persistence fails', async () => {
    const h = harness();
    h.tx.outboxEvent.create.mockRejectedValueOnce(new Error('persistence failure'));
    await expect(
      h.service.receive(
        'po-1',
        { operationId: op1, lines: [{ lineId: 'l1', quantity: 5 }] },
        context,
      ),
    ).rejects.toThrow('persistence failure');
    expect(h.lines()[0].receivedQuantity).toBeNull();
    expect(h.order().status).toBe('approved');
    expect(h.productCost()).toBe(10);
    expect(h.emitter.emitAsync).not.toHaveBeenCalled();
  });

  it('preserves fractional quantities and never converts receipt quantities to currency', async () => {
    const h = harness();
    await h.service.receive(
      'po-1',
      { operationId: op1, lines: [{ lineId: 'l1', quantity: 0.125 }] },
      context,
    );
    expect(h.lines()[0].receivedQuantity.toNumber()).toBe(0.125);
    expect(h.events().get(op1).payload.event.metadata.lines[0].quantity).toBe(0.125);
  });

  it('rejects missing product/warehouse instead of losing physical goods', async () => {
    const h = harness();
    h.lines()[0].productId = null;
    await expect(
      h.service.receive(
        'po-1',
        { operationId: op1, lines: [{ lineId: 'l1', quantity: 1 }] },
        context,
      ),
    ).rejects.toThrow('requires a product');
    expect(h.outbox().size).toBe(0);
  });

  it('rejects damaged quantities above the received quantity', async () => {
    const h = harness();
    await expect(
      h.service.receive(
        'po-1',
        { operationId: op1, lines: [{ lineId: 'l1', quantity: 1, damagedQuantity: 2 }] },
        context,
      ),
    ).rejects.toThrow('valid quantities, damage and unit cost');
    expect(h.tx.documentLine.updateMany).not.toHaveBeenCalled();
  });
});
