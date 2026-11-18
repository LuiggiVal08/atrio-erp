import { Injectable, Inject, NotFoundException, BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { IPurchasingRepository, PURCHASING_REPOSITORY, ReceiptContext, ReceiptLine } from '../domain/purchasing.repository.interface';
import { CreateDocumentUseCase } from '@/modules/document-engine/application/create-document.use-case';
import { DocumentType } from '@/modules/document-engine/domain/document.entity';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { AuditService } from '@/common/audit/audit.service';
import { PurchasingFxService } from './purchasing-fx.service';

export interface CreatePurchaseOrderLineInput {
  productId: string;
  warehouseId: string;
  quantity: number;
  unitCost: number;
  taxRate?: number;
  description?: string;
}

export interface CreatePurchaseOrderInput {
  tenantId: string; createdById: string; documentId?: string; vendorId: string;
  subtotal: number; taxAmount: number; total: number; currency: string; notes?: string; expectedDate?: string;
  lines?: CreatePurchaseOrderLineInput[];
  manualRate?: number;
  rateReason?: string;
}

@Injectable()
export class PurchaseOrderService {
  constructor(
    @Inject(PURCHASING_REPOSITORY) private readonly repo: IPurchasingRepository,
    private readonly eventEmitter: EventEmitter2,
    private readonly createDocument: CreateDocumentUseCase,
    private readonly prisma: PrismaService,
    private readonly fx: PurchasingFxService,
    private readonly audit: AuditService,
  ) {}

  private normalizeCurrency(currency?: string): string {
    return !currency || currency === 'VED' ? 'VES' : currency;
  }

  async create(data: CreatePurchaseOrderInput) {
    const lines = data.lines?.length ? data.lines : undefined;
    const totals = lines
      ? await this.totalsFromLines(data.tenantId, data.vendorId, lines)
      : { subtotal: data.subtotal, taxAmount: data.taxAmount, total: data.total };

    const currency = this.normalizeCurrency(data.currency);
    const fx = await this.fx.resolve({
      tenantId: data.tenantId,
      currency,
      manualRate: data.manualRate,
      rateReason: data.rateReason,
    });
    const documentId = data.documentId ?? await this.createPurchaseDocument({
      tenantId: data.tenantId,
      createdById: data.createdById,
      currency,
      notes: data.notes,
      lines,
      ...totals,
    });
    const expectedDate = data.expectedDate ?? await this.defaultExpectedDate(data.tenantId, data.vendorId);

    return this.prisma.$transaction(async (tx) => {
      const order = await this.repo.createOrder({
        tenantId: data.tenantId,
        documentId,
        vendorId: data.vendorId,
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        total: totals.total,
        currency,
        notes: data.notes,
        expectedDate,
        createdById: data.createdById,
        updatedById: data.createdById,
        exchangeRate: fx.exchangeRate,
        officialRate: fx.officialRate,
        rateVariancePct: fx.rateVariancePct,
        rateSource: fx.rateSource,
        rateFrozenAt: fx.rateFrozenAt,
        rateReason: fx.rateReason,
        tx,
      });

      if (fx.requiresAudit) {
        await this.audit.log({
          tenantId: data.tenantId,
          userId: data.createdById,
          action: 'RATE_EXCEPTION',
          entityType: 'PurchaseOrder',
          entityId: order.id,
          resource: 'purchasing/orders',
          before: {
            officialRate: fx.officialRate?.toString() ?? null,
            rateSource: 'OFFICIAL',
          },
          after: {
            manualRate: fx.exchangeRate.toString(),
            officialRate: fx.officialRate?.toString() ?? null,
            rateVariancePct: fx.rateVariancePct?.toString() ?? null,
            thresholdPct: fx.thresholdPct.toString(),
            exceedsThreshold: fx.exceedsThreshold,
            rateFrozenAt: fx.rateFrozenAt.toISOString(),
            rateReason: fx.rateReason,
            rateSource: fx.rateSource,
          },
          tx,
        });
      }

      return order;
    });
  }

  private async totalsFromLines(tenantId: string, vendorId: string, lines: CreatePurchaseOrderLineInput[]) {
    await this.repo.validateOrderLines(tenantId, vendorId, lines);
    const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
    const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0));
    const taxAmount = roundMoney(
      lines.reduce((sum, line) => sum + line.quantity * line.unitCost * (line.taxRate ?? 0) / 100, 0),
    );
    return { subtotal, taxAmount, total: roundMoney(subtotal + taxAmount) };
  }

  private async createPurchaseDocument(data: {
    tenantId: string; createdById: string; subtotal: number; taxAmount: number; currency: string; notes?: string;
    lines?: CreatePurchaseOrderLineInput[];
  }): Promise<string> {
    const taxRate = data.subtotal > 0 ? (data.taxAmount / data.subtotal) * 100 : 0;
    const lines = data.lines?.length
      ? data.lines.map(line => ({
          description: line.description ?? 'Purchase order line',
          quantity: line.quantity,
          unitPrice: line.unitCost,
          taxRate: line.taxRate ?? 0,
          productId: line.productId,
          warehouseId: line.warehouseId,
        }))
      : [{ description: 'Purchase order', quantity: 1, unitPrice: data.subtotal, taxRate }];
    const document = await this.createDocument.execute(
      {
        documentType: DocumentType.PURCHASE_ORDER,
        currency: data.currency,
        notes: data.notes,
        lines,
      },
      { tenantId: data.tenantId, userId: data.createdById },
    );
    return document.id;
  }

  private async defaultExpectedDate(tenantId: string, vendorId: string): Promise<string | undefined> {
    const deliveryDays = await this.repo.findVendorDeliveryDays(tenantId, vendorId);
    if (deliveryDays == null) return undefined;

    const date = new Date();
    date.setDate(date.getDate() + deliveryDays);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  async findAll(tenantId: string) {
    return this.repo.findOrdersByTenant(tenantId);
  }

  async findById(id: string, tenantId?: string) {
    const order = await this.repo.findOrderById(id);
    if (!order || (tenantId && order.tenantId !== tenantId)) throw new NotFoundException('Purchase order not found');
    return { ...order, lines: await this.repo.findOrderLines(id) };
  }

  async update(id: string, data: Partial<{ vendorId: string; subtotal: number; taxAmount: number; total: number; currency: string; notes: string; expectedDate: string; status: string }>, tenantId?: string, updatedById?: string) {
    const order = await this.repo.findOrderById(id);
    if (!order) throw new NotFoundException('Purchase order not found');

    if (tenantId && order.tenantId !== tenantId) throw new NotFoundException('Purchase order not found');
    if (data.status && data.status !== order.status) throw new BadRequestException('Use purchase order lifecycle actions to change status');
    const updateData: any = { ...data };
    if (data.currency) updateData.currency = this.normalizeCurrency(data.currency);
    if (data.expectedDate) updateData.expectedDate = new Date(data.expectedDate);

    return this.repo.updateOrder(id, { ...updateData, updatedById });
  }

  async transitionStatus(id: string, status: string, tenantId?: string, userId?: string) {
    const order = await this.repo.findOrderById(id);
    if (!order || (tenantId && order.tenantId !== tenantId)) throw new NotFoundException('Purchase order not found');
    const allowed: Record<string, string[]> = {
      pending: ['approved', 'cancelled'],
      approved: ['partial', 'received', 'cancelled'],
      partial: ['received', 'cancelled'],
      received: [],
      cancelled: [],
    };
    if (!allowed[order.status]?.includes(status)) {
      throw new BadRequestException(`Cannot transition purchase order from ${order.status} to ${status}`);
    }
    return this.repo.updateOrderStatus(id, status, userId);
  }

  async delete(id: string, tenantId?: string) {
    const order = await this.repo.findOrderById(id);
    if (!order || (tenantId && order.tenantId !== tenantId)) throw new NotFoundException('Purchase order not found');
    if (['partial', 'received'].includes(order.status)) throw new BadRequestException('Received orders cannot be deleted');
    await this.repo.deleteOrder(id);
  }

  async approve(id: string, tenantId?: string, userId?: string) {
    const order = await this.repo.findOrderById(id);
    if (!order || (tenantId && order.tenantId !== tenantId)) throw new NotFoundException('Purchase order not found');
    if (order.status !== 'pending') throw new BadRequestException('Only pending purchase orders can be approved');
    return this.repo.updateOrderStatus(id, 'approved', userId);
  }

  async returnOrder(id: string, data: {
    reason: string; reasonCode?: string; resolution?: string; supplierCreditNo?: string; warehouseId?: string;
    subtotal: number; taxAmount: number; total: number;
    lines: Array<{ productId: string; warehouseId: string; quantity: number; unitPrice: number }>;
    userId?: string;
  }, tenantId?: string) {
    const order = await this.repo.findOrderById(id);
    if (!order || (tenantId && order.tenantId !== tenantId)) throw new NotFoundException('Purchase order not found');
    if (order.status !== 'received') throw new BadRequestException('Only received purchase orders can be returned');

    await this.repo.validateReturnLines(order.tenantId, data.lines);
    const ret = await this.repo.createReturn({
      tenantId: order.tenantId,
      purchaseOrderId: id,
      reason: data.reason,
      reasonCode: data.reasonCode,
      resolution: data.resolution ?? 'supplier_credit',
      supplierCreditNo: data.supplierCreditNo,
      warehouseId: data.warehouseId,
      userId: data.userId,
      lines: data.lines,
      subtotal: data.subtotal,
      taxAmount: data.taxAmount,
      total: data.total,
      createdById: data.userId,
      updatedById: data.userId,
    });

    return ret;
  }

  async receive(id: string, dto?: { operationId?: string; lines: ReceiptLine[] }, context?: ReceiptContext) {
    if (!dto?.lines?.length) throw new BadRequestException('At least one received line is required');
    const seen = new Set<string>();
    for (const line of dto.lines) {
      if (!line.lineId || seen.has(line.lineId) || !Number.isFinite(line.quantity) || line.quantity <= 0 ||
        Math.abs(line.quantity * 10000 - Math.round(line.quantity * 10000)) > 1e-7) {
        throw new BadRequestException('Receipt lines must be unique and quantities positive with at most four decimals');
      }
      seen.add(line.lineId);
    }
    if (!context) throw new BadRequestException('Receipt tenant and actor are required');
    const result = await this.repo.receiveOrder(id, { operationId: dto.operationId ?? randomUUID(), lines: dto.lines }, context);
    await this.dispatchReceipt(result.event);
    return result.order;
  }

  async completeReceive(id: string, dto: { operationId?: string } = {}, context?: ReceiptContext) {
    if (!context) throw new BadRequestException('Receipt tenant and actor are required');
    const result = await this.repo.receiveOrder(id, { operationId: dto.operationId ?? randomUUID(), complete: true }, context);
    await this.dispatchReceipt(result.event);
    return result.order;
  }

  private async dispatchReceipt(event: unknown) {
    try {
      await this.eventEmitter.emitAsync('document.received', event);
    } catch {
      throw new ServiceUnavailableException('Receipt persisted but stock dispatch failed; retry the same operation');
    }
  }
}
