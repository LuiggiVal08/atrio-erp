import { OperationalAlertsService } from '../../../src/modules/notifications/application/operational-alerts.service';

const createdAt = new Date('2026-11-23T07:52:00.000Z');

function setup(overrides: Record<string, any> = {}) {
  const documents = overrides.documents ?? [
    {
      id: 'doc-1',
      documentType: 'purchase_order',
      documentNumber: 'OC-001',
      currency: 'VES',
      grandTotal: { toNumber: () => 100.5 },
      createdAt,
    },
  ];
  const reorderPoints = overrides.reorderPoints ?? [
    {
      id: 'rp-1',
      productId: 'p-1',
      warehouseId: 'w-1',
      minQuantity: 10,
      product: { name: 'PVC' },
      warehouse: { name: 'Principal' },
    },
  ];
  const stocks = overrides.stocks ?? [{ productId: 'p-1', warehouseId: 'w-1', quantity: 4 }];
  const sessions = overrides.sessions ?? [
    { id: 's-1', cashRegisterId: 'cr-1', closingDifference: -5, hasDiscrepancy: true },
  ];
  const outbox = overrides.outbox ?? [
    { id: 'ob-1', eventType: 'document.received', lastError: 'boom' },
  ];
  const systemEvents = overrides.systemEvents ?? [
    { id: 'se-1', severity: 'ERROR', type: 'ACCOUNT_LOCKED', message: 'Account locked' },
  ];

  const prisma = {
    document: { findMany: jest.fn().mockResolvedValue(documents) },
    reorderPoint: { findMany: jest.fn().mockResolvedValue(reorderPoints) },
    stock: { findMany: jest.fn().mockResolvedValue(stocks) },
    posSession: { findMany: jest.fn().mockResolvedValue(sessions) },
    outboxEvent: { findMany: jest.fn().mockResolvedValue(outbox) },
  };
  const systemEventService = { list: jest.fn().mockResolvedValue({ items: systemEvents }) };
  const notifications = {
    record: jest.fn().mockResolvedValue({ id: 'n-1' }),
    removeStale: jest.fn().mockResolvedValue({ removed: 0 }),
  };
  const service = new OperationalAlertsService(
    prisma as any,
    systemEventService as any,
    notifications as any,
  );
  return { service, prisma, systemEventService, notifications };
}

describe('OperationalAlertsService', () => {
  it('records actionable alerts from the current tenant state and removes resolved ones', async () => {
    const { service, notifications } = setup();

    await service.sync('t-1');

    expect(notifications.record).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't-1',
        category: 'APPROVAL',
        type: 'approval.purchase-order',
        titleKey: 'approval.purchaseOrder',
        params: { document: 'OC-001' },
        entityType: 'document',
        entityId: 'doc-1',
        actionRoute: '/purchasing',
        dedupeKey: 'approval:doc-1',
        severity: 'WARNING',
        dueAt: createdAt,
        amount: 100.5,
        currency: 'VES',
      }),
    );
    expect(notifications.record).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'STOCK',
        type: 'stock.low',
        titleKey: 'stock.low',
        params: { product: 'PVC', warehouse: 'Principal', quantity: 4, minimum: 10 },
        dedupeKey: 'stock:p-1:w-1',
        actionRoute: '/inventory/reorder-points',
      }),
    );
    expect(notifications.record).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'SYSTEM',
        type: 'cash.requires-approval',
        titleKey: 'cash.requiresApproval',
        dedupeKey: 'cash:s-1',
        actionRoute: '/cash/sessions/s-1',
        severity: 'CRITICAL',
      }),
    );
    expect(notifications.record).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'SYSTEM',
        type: 'system.outbox-failed',
        dedupeKey: 'outbox:ob-1',
        actionRoute: '/audit/logs',
        severity: 'CRITICAL',
      }),
    );
    expect(notifications.record).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'SYSTEM',
        type: 'system.error',
        params: { message: 'Account locked' },
        dedupeKey: 'system-event:se-1',
        actionRoute: '/audit/logs',
      }),
    );
    expect(notifications.removeStale).toHaveBeenCalledWith(
      't-1',
      ['approval:doc-1', 'stock:p-1:w-1', 'cash:s-1', 'outbox:ob-1', 'system-event:se-1'],
      ['approval:', 'stock:', 'cash:', 'outbox:', 'system-event:'],
    );
  });

  it('marks an exhausted product as critical and skips stock above the minimum', async () => {
    const { service, notifications } = setup({
      stocks: [{ productId: 'p-1', warehouseId: 'w-1', quantity: 0 }],
    });

    await service.sync('t-1');

    expect(notifications.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'stock.out',
        titleKey: 'stock.out',
        severity: 'CRITICAL',
      }),
    );
  });

  it('does not emit alerts when there is nothing actionable', async () => {
    const { service, notifications } = setup({
      documents: [],
      reorderPoints: [],
      stocks: [],
      sessions: [],
      outbox: [],
      systemEvents: [],
    });

    await service.sync('t-1');

    expect(notifications.record).not.toHaveBeenCalled();
    expect(notifications.removeStale).toHaveBeenCalledWith(
      't-1',
      [],
      ['approval:', 'stock:', 'cash:', 'outbox:', 'system-event:'],
    );
  });
});
