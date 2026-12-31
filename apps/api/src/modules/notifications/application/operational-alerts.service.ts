import { Injectable } from '@nestjs/common';
import { SystemEventSeverity } from '@prisma/client';

import { SystemEventService } from '@/common/audit/system-event.service';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { NotificationInput } from '../domain/notifications.repository.interface';
import { NotificationsService } from './notifications.service';

const APPROVALS: Record<string, { type: string; titleKey: string; route: string }> = {
  purchase_order: {
    type: 'approval.purchase-order',
    titleKey: 'approval.purchaseOrder',
    route: '/purchasing',
  },
  purchase_invoice: {
    type: 'approval.purchase-invoice',
    titleKey: 'approval.purchaseInvoice',
    route: '/purchasing/invoices',
  },
  sales_invoice: {
    type: 'approval.sales-invoice',
    titleKey: 'approval.salesInvoice',
    route: '/pos',
  },
};

@Injectable()
export class OperationalAlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly systemEvents: SystemEventService,
    private readonly notifications: NotificationsService,
  ) {}

  async sync(tenantId: string): Promise<void> {
    const [documents, reorderPoints, stocks, sessions, outbox, systemEvents] = await Promise.all([
      this.prisma.document.findMany({
        where: { tenantId, status: 'pending_approval', deletedAt: null },
        select: {
          id: true,
          documentType: true,
          documentNumber: true,
          currency: true,
          grandTotal: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.reorderPoint.findMany({
        where: { tenantId, isActive: true },
        include: { product: { select: { name: true } }, warehouse: { select: { name: true } } },
      }),
      this.prisma.stock.findMany({
        where: { product: { tenantId } },
        select: { productId: true, warehouseId: true, quantity: true },
      }),
      this.prisma.posSession.findMany({
        where: {
          tenantId,
          status: 'open',
          OR: [{ requiresApproval: true }, { hasDiscrepancy: true }],
        },
        select: { id: true, closingDifference: true },
        orderBy: { openedAt: 'desc' },
        take: 50,
      }),
      this.prisma.outboxEvent.findMany({
        where: { tenantId, status: 'failed' },
        select: { id: true, eventType: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.systemEvents.list({ tenantId, severity: SystemEventSeverity.ERROR, limit: 20 }),
    ]);

    const inputs: NotificationInput[] = [];

    for (const document of documents) {
      const config = APPROVALS[document.documentType];
      if (!config) continue;
      inputs.push({
        tenantId,
        category: 'APPROVAL',
        type: config.type,
        titleKey: config.titleKey,
        params: { document: document.documentNumber },
        entityType: 'document',
        entityId: document.id,
        actionRoute: config.route,
        dedupeKey: `approval:${document.id}`,
        severity: 'WARNING',
        dueAt: document.createdAt,
        amount: this.toNumber(document.grandTotal),
        currency: document.currency,
      });
    }

    const quantities = new Map(
      stocks.map((stock) => [`${stock.productId}:${stock.warehouseId}`, Number(stock.quantity)]),
    );
    for (const point of reorderPoints) {
      const quantity = quantities.get(`${point.productId}:${point.warehouseId}`) ?? 0;
      if (quantity >= Number(point.minQuantity)) continue;
      const isOut = quantity <= 0;
      inputs.push({
        tenantId,
        category: 'STOCK',
        type: isOut ? 'stock.out' : 'stock.low',
        titleKey: isOut ? 'stock.out' : 'stock.low',
        params: {
          product: point.product.name,
          warehouse: point.warehouse.name,
          quantity,
          minimum: point.minQuantity,
        },
        entityType: 'product',
        entityId: point.productId,
        actionRoute: '/inventory/reorder-points',
        dedupeKey: `stock:${point.productId}:${point.warehouseId}`,
        severity: isOut ? 'CRITICAL' : 'WARNING',
      });
    }

    for (const session of sessions) {
      inputs.push({
        tenantId,
        category: 'SYSTEM',
        type: 'cash.requires-approval',
        titleKey: 'cash.requiresApproval',
        params: { difference: session.closingDifference },
        entityType: 'pos-session',
        entityId: session.id,
        actionRoute: `/cash/sessions/${session.id}`,
        dedupeKey: `cash:${session.id}`,
        severity: 'CRITICAL',
      });
    }

    for (const event of outbox) {
      inputs.push({
        tenantId,
        category: 'SYSTEM',
        type: 'system.outbox-failed',
        titleKey: 'system.outboxFailed',
        params: { eventType: event.eventType },
        entityType: 'outbox-event',
        entityId: event.id,
        actionRoute: '/audit/logs',
        dedupeKey: `outbox:${event.id}`,
        severity: 'CRITICAL',
      });
    }

    for (const event of systemEvents.items) {
      inputs.push({
        tenantId,
        category: 'SYSTEM',
        type: 'system.error',
        titleKey: 'system.error',
        params: { message: event.message },
        entityType: 'system-event',
        entityId: event.id,
        actionRoute: '/audit/logs',
        dedupeKey: `system-event:${event.id}`,
        severity: 'WARNING',
      });
    }

    await Promise.all(inputs.map((input) => this.notifications.record(input)));
    await this.notifications.removeStale(
      tenantId,
      inputs.map((input) => input.dedupeKey),
      ['approval:', 'stock:', 'cash:', 'outbox:', 'system-event:'],
    );
  }

  private toNumber(value: unknown): number | null {
    if (value == null) return null;
    if (typeof value === 'number') return value;
    if (typeof value === 'object' && value !== null && 'toNumber' in value) {
      return (value as { toNumber: () => number }).toNumber();
    }
    return Number(value);
  }
}
