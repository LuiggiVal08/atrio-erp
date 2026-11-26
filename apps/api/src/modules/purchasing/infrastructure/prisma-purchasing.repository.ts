import { Inject, Injectable, BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { InventoryRepository } from '@/modules/inventory/domain/inventory.repository.interface';
import {
  IPurchasingRepository,
  OrderLineInfo,
  ReceiptLine,
  ReceiptGuide,
  ReceiptRequest,
  ReceiptContext,
  ReceiptEvent,
  CreatePurchaseInvoiceData,
  OutboxEventData,
} from '../domain/purchasing.repository.interface';
import { PurchaseOrder } from '../domain/purchase-order.entity';
import { PurchaseReturn } from '../domain/purchase-return.entity';
import { PurchaseInvoice, PurchaseInvoiceLineData, PurchaseInvoiceStatus } from '../domain/purchase-invoice.entity';
import { calculateWeightedAverageCost, toBaseQuantity, toBaseUnitCost } from '../domain/unit-cost';
import { toInvoiceSupplierPriceInput } from '../domain/supplier-product-price';
import { getCurrencyDigits } from '@/common/utils/currency';

const FRACTIONAL_PRODUCT_UNITS = new Set([
  'm', 'cm', 'mm', 'metro', 'metros', 'centimetro', 'centimetros', 'milimetro', 'milimetros',
  'g', 'kg', 'gramo', 'gramos', 'kilo', 'kilos', 'kilogramo', 'kilogramos', 'lb', 'libra', 'libras',
  'l', 'ml', 'litro', 'litros', 'mililitro', 'mililitros', 'galon', 'galones',
  'tonelada', 'toneladas', 'pulgada', 'pulgadas', 'pie', 'pies',
  'm2', 'm3', 'tubo', 'tubos', 'rollo', 'rollos',
]);

function normalizeUnit(unit?: string | null): string {
  return (unit ?? '')
    .trim()
    .toLowerCase()
    .replace(/[áä]/g, 'a')
    .replace(/[éë]/g, 'e')
    .replace(/[íï]/g, 'i')
    .replace(/[óö]/g, 'o')
    .replace(/[úü]/g, 'u');
}

function allowsFractionalQuantity(unit?: string | null): boolean {
  return FRACTIONAL_PRODUCT_UNITS.has(normalizeUnit(unit));
}

@Injectable()
export class PrismaPurchasingRepository implements IPurchasingRepository {
  constructor(
    private readonly prisma: PrismaService,
    @Inject('InventoryRepository') private readonly inventory: InventoryRepository,
  ) {}

  private map(r: any, vendorName?: string | null): PurchaseOrder {
    return new PurchaseOrder(
      r.id, r.tenantId, r.documentId, r.vendorId, r.status, r.subtotal, r.taxAmount, r.total,
      r.currency, r.notes, r.createdAt, r.updatedAt, r.expectedDate ?? null, r.receivedAt ?? null,
      vendorName ?? r.vendorName ?? r.vendorId,
      r.supplierTaxIdValue ?? null, r.supplierTaxIdCountry ?? null, r.supplierTaxIdType ?? null,
      r.supplierFiscalCondition ?? null, r.paymentTerms ?? null, r.issueDate ?? null,
      r.supplierQuoteReference ?? null, r.baseCurrency ?? 'VES', r.baseTotal ?? 0,
      r.globalDiscountRate ?? 0, r.globalDiscountAmount ?? 0, r.withholdingAmount ?? 0,
      r.supplierNotes ?? null, r.internalNotes ?? null,
      r.exchangeRate == null ? 1 : Number(r.exchangeRate),
      r.officialRate == null ? null : Number(r.officialRate),
      r.rateVariancePct == null ? null : Number(r.rateVariancePct),
      r.rateSource ?? 'BASE', r.rateFrozenAt ?? null, r.rateReason ?? null,
    );
  }

  private async findVendorNames(vendorIds: string[]): Promise<Map<string, string>> {
    const ids = Array.from(new Set(vendorIds.filter(Boolean)));
    if (!ids.length) return new Map();

    const [partners, vendors] = await Promise.all([
      this.prisma.partner.findMany({ where: { id: { in: ids } }, select: { id: true, legalName: true } }),
      this.prisma.vendor.findMany({ where: { id: { in: ids } }, select: { id: true, legalName: true } }),
    ]);

    return new Map([
      ...vendors.map((vendor) => [vendor.id, vendor.legalName] as const),
      ...partners.map((partner) => [partner.id, partner.legalName] as const),
    ]);
  }

  private async mapWithVendorName(r: any): Promise<PurchaseOrder> {
    const names = await this.findVendorNames([r.vendorId]);
    return this.map(r, names.get(r.vendorId));
  }

  private mapReturn(r: any): PurchaseReturn {
    return new PurchaseReturn(
      r.id, r.tenantId, r.purchaseOrderId, r.reason, r.subtotal, r.taxAmount, r.total,
      r.status, r.returnedAt, r.createdAt, r.updatedAt,
      r.reasonCode, r.resolution, r.warehouseId, r.supplierCreditNo, r.userId, r.lines ?? [],
    );
  }

  private mapInvoiceLine(line: any): PurchaseInvoiceLineData {
    return {
      id: line.id,
      tenantId: line.tenantId,
      invoiceId: line.invoiceId,
      documentLineId: line.documentLineId,
      purchaseOrderLineId: line.purchaseOrderLineId ?? null,
      lineNumber: line.lineNumber,
      description: line.description,
      quantity: Number(line.quantity),
      unitPrice: Number(line.unitPrice),
      taxRate: Number(line.taxRate),
      discountRate: line.discountRate == null ? null : Number(line.discountRate),
      discountAmount: Number(line.discountAmount),
      lineTotal: Number(line.lineTotal),
      matchedQuantity: line.matchedQuantity == null ? null : Number(line.matchedQuantity),
      productId: line.productId ?? null,
      warehouseId: line.warehouseId ?? null,
      unitOfMeasure: line.unitOfMeasure ?? null,
      note: line.note ?? null,
      taxes: (line.taxes ?? []).map((tax: any) => ({
        taxType: tax.taxType,
        baseImponible: Number(tax.baseImponible),
        percentage: Number(tax.percentage),
        amount: Number(tax.amount),
        isWithholding: Boolean(tax.isWithholding),
        isCreditFiscal: Boolean(tax.isCreditFiscal),
      })),
    };
  }

  private mapInvoice(r: any): PurchaseInvoice {
    const lines = (r.lines ?? []).map((line: any) => this.mapInvoiceLine(line));
    return new PurchaseInvoice(
      r.id, r.tenantId, r.documentId, r.purchaseOrderId, r.vendorId,
      r.status as PurchaseInvoiceStatus, r.invoiceNumber, r.controlNumber ?? null,
      r.issueDate, r.dueDate ?? null, r.currency,
      r.exchangeRate == null ? 1 : Number(r.exchangeRate),
      r.baseCurrency ?? 'VES', Number(r.subtotal ?? 0), Number(r.taxAmount ?? 0),
      Number(r.discountAmount ?? 0), Number(r.withholdingAmount ?? 0),
      Number(r.creditFiscalAmount ?? 0), Number(r.total ?? 0),
      Number(r.paidAmount ?? 0), Number(r.creditedAmount ?? 0),
      r.supplierTaxIdValue ?? null, r.supplierTaxIdCountry ?? null,
      r.supplierTaxIdType ?? null, r.supplierFiscalCondition ?? null,
      r.paymentTerms ?? null, r.matchStatus ?? null, r.matchDetails ?? null,
      r.notes ?? null, r.approvedAt ?? null, r.paidAt ?? null, r.closedAt ?? null,
      r.createdById ?? null, r.updatedById ?? null, r.createdAt, r.updatedAt,
      r.deletedAt ?? null, lines,
    );
  }

  async createOrder(data: { tenantId: string; documentId: string; vendorId: string; status?: string; subtotal: number; taxAmount: number; total: number; currency: string; notes?: string; expectedDate?: string; supplierTaxIdValue?: string; supplierTaxIdCountry?: string; supplierTaxIdType?: string; supplierFiscalCondition?: string; paymentTerms?: string; issueDate?: string; supplierQuoteReference?: string; baseCurrency?: string; baseTotal?: number; globalDiscountRate?: number; globalDiscountAmount?: number; withholdingAmount?: number; supplierNotes?: string; internalNotes?: string; createdById?: string; updatedById?: string; exchangeRate?: Prisma.Decimal; officialRate?: Prisma.Decimal | null; rateVariancePct?: Prisma.Decimal | null; rateSource?: string; rateFrozenAt?: Date | null; rateReason?: string | null; tx?: Prisma.TransactionClient }): Promise<PurchaseOrder> {
    const db = data.tx ?? this.prisma;
    const r = await db.purchaseOrder.create({
      data: {
        tenantId: data.tenantId,
        documentId: data.documentId,
        vendorId: data.vendorId,
        status: data.status ?? 'pending',
        subtotal: data.subtotal,
        taxAmount: data.taxAmount,
        total: data.total,
        currency: data.currency,
        notes: data.notes ?? data.supplierNotes ?? null,
        expectedDate: data.expectedDate ? new Date(data.expectedDate) : undefined,
        supplierTaxIdValue: data.supplierTaxIdValue ?? null,
        supplierTaxIdCountry: data.supplierTaxIdCountry ?? null,
        supplierTaxIdType: data.supplierTaxIdType ?? null,
        supplierFiscalCondition: data.supplierFiscalCondition ?? null,
        paymentTerms: data.paymentTerms ?? null,
        issueDate: data.issueDate ? new Date(data.issueDate) : undefined,
        supplierQuoteReference: data.supplierQuoteReference ?? null,
        baseCurrency: data.baseCurrency ?? 'VES',
        baseTotal: data.baseTotal ?? 0,
        globalDiscountRate: data.globalDiscountRate ?? 0,
        globalDiscountAmount: data.globalDiscountAmount ?? 0,
        withholdingAmount: data.withholdingAmount ?? 0,
        supplierNotes: data.supplierNotes ?? data.notes ?? null,
        internalNotes: data.internalNotes ?? null,
        createdById: data.createdById ?? null,
        updatedById: data.updatedById ?? data.createdById ?? null,
        exchangeRate: data.exchangeRate ?? new Prisma.Decimal(1),
        officialRate: data.officialRate ?? null,
        rateVariancePct: data.rateVariancePct ?? null,
        rateSource: data.rateSource ?? 'BASE',
        rateFrozenAt: data.rateFrozenAt ?? null,
        rateReason: data.rateReason ?? null,
      },
    });
    return this.mapWithVendorName(r);
  }

  async findOrdersByTenant(tenantId: string): Promise<PurchaseOrder[]> {
    const records = await this.prisma.purchaseOrder.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' } });
    const names = await this.findVendorNames(records.map((r) => r.vendorId));
    return records.map((r) => this.map(r, names.get(r.vendorId)));
  }

  async findOrderById(id: string): Promise<PurchaseOrder | null> {
    const r = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!r) return null;
    return this.mapWithVendorName(r);
  }

  async findVendorDeliveryDays(tenantId: string, vendorId: string): Promise<number | null> {
    const partner = await this.prisma.partner.findFirst({
      where: { id: vendorId, tenantId },
      select: { deliveryDays: true },
    });
    return partner?.deliveryDays ?? null;
  }

  async updateOrderStatus(id: string, status: string, updatedById?: string, tx?: Prisma.TransactionClient): Promise<PurchaseOrder> {
    const db = tx ?? this.prisma;
    const r = await db.purchaseOrder.update({
      where: { id },
      data: { status, updatedById: updatedById ?? null },
    });
    return this.mapWithVendorName(r);
  }

  async updateOrder(id: string, data: Partial<{ vendorId: string; subtotal: number; taxAmount: number; total: number; currency: string; notes: string | null; status: string; receivedAt: Date | null; expectedDate: Date | null; updatedById: string; supplierTaxIdValue: string | null; supplierTaxIdCountry: string | null; supplierTaxIdType: string | null; supplierFiscalCondition: string | null; paymentTerms: string | null; issueDate: Date | null; supplierQuoteReference: string | null; baseCurrency: string; baseTotal: number; globalDiscountRate: number; globalDiscountAmount: number; withholdingAmount: number; supplierNotes: string | null; internalNotes: string | null }>, tx?: Prisma.TransactionClient): Promise<PurchaseOrder> {
    const db = tx ?? this.prisma;
    const r = await db.purchaseOrder.update({ where: { id }, data: { ...data, updatedById: data.updatedById ?? null } });
    return this.mapWithVendorName(r);
  }

  async deleteOrder(id: string): Promise<void> {
    await this.prisma.purchaseOrder.deleteMany({ where: { id } });
  }

  async createReturn(data: any): Promise<PurchaseReturn> {
    const db = data.tx ?? this.prisma;
    const { tx: _tx, ...values } = data;
    const r = await db.purchaseReturn.create({
      data: {
        ...values,
        createdById: data.createdById ?? data.userId ?? null,
        updatedById: data.updatedById ?? data.userId ?? null,
      },
    });
    return this.mapReturn(r);
  }

  async findReturnsByOrder(purchaseOrderId: string): Promise<PurchaseReturn[]> {
    const records = await this.prisma.purchaseReturn.findMany({ where: { purchaseOrderId }, orderBy: { createdAt: 'desc' } });
    return records.map(r => this.mapReturn(r));
  }

  async findReturnsByTenant(tenantId: string): Promise<PurchaseReturn[]> {
    const records = await this.prisma.purchaseReturn.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' } });
    return records.map(r => this.mapReturn(r));
  }

  async findReturnById(id: string): Promise<PurchaseReturn | null> {
    const r = await this.prisma.purchaseReturn.findUnique({ where: { id } });
    if (!r) return null;
    return this.mapReturn(r);
  }

  async updateReturnStatus(id: string, status: string): Promise<PurchaseReturn> {
    const r = await this.prisma.purchaseReturn.update({ where: { id }, data: { status } });
    return this.mapReturn(r);
  }

  async deleteReturn(id: string): Promise<void> {
    await this.prisma.purchaseReturn.deleteMany({ where: { id } });
  }

  async findOrderLines(orderId: string, tenantId?: string, tx?: Prisma.TransactionClient): Promise<OrderLineInfo[]> {
    const db = tx ?? this.prisma;
    const order = await db.purchaseOrder.findFirst({
      where: { id: orderId, ...(tenantId ? { tenantId } : {}) },
      select: { documentId: true, tenantId: true },
    });
    if (!order) return [];
    const lines = await db.documentLine.findMany({
      where: { documentId: order.documentId },
      orderBy: { lineNumber: 'asc' },
    });
    const taxes = await db.purchaseOrderLineTax.findMany({
      where: { tenantId: tenantId ?? order.tenantId, lineId: { in: lines.map(line => line.id) } },
      orderBy: { createdAt: 'asc' },
    });
    return lines.map(l => ({
      lineId: l.id,
      description: l.description,
      unitPrice: Number(l.unitPrice),
      productId: l.productId,
      warehouseId: l.warehouseId,
      quantity: Number(l.quantity),
      receivedQuantity: l.receivedQuantity ? Number(l.receivedQuantity) : null,
      unitOfMeasure: l.unitOfMeasure,
      note: l.note,
      taxes: taxes.filter(tax => tax.lineId === l.id).map(tax => ({
        taxType: tax.taxType,
        baseImponible: Number(tax.baseImponible),
        percentage: Number(tax.percentage),
        amount: Number(tax.amount),
        isWithholding: tax.isWithholding,
      })),
    }));
  }

  private normalizeDispatchGuide(guide?: ReceiptGuide): ReceiptGuide | null {
    if (!guide) return null;
    return {
      type: guide.type,
      number: guide.number.trim(),
      country: guide.country?.toUpperCase() ?? null,
      issuedAt: guide.issuedAt ? new Date(guide.issuedAt).toISOString() : null,
      note: guide.note?.trim() || null,
    };
  }

  async receiveOrder(id: string, request: ReceiptRequest, context: ReceiptContext): Promise<{ order: PurchaseOrder; event: ReceiptEvent }> {
    return this.prisma.$transaction(async tx => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM purchase_orders WHERE id = ${id}::uuid AND tenant_id = ${context.tenantId}::uuid FOR UPDATE`;
      if (!locked.length) throw new NotFoundException('Purchase order not found');
      const order = await tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
      await tx.$queryRaw`SELECT id FROM document_lines WHERE document_id = ${order.documentId}::uuid ORDER BY line_number FOR UPDATE`;
      const dispatchGuide = this.normalizeDispatchGuide(request.dispatchGuide);
      const canonical = JSON.stringify({ complete: !!request.complete, dispatchGuide, lines: (request.lines ?? []).map(l => ({
        lineId: l.lineId, quantity: l.quantity, productId: l.productId ?? null, warehouseId: l.warehouseId ?? null,
        damagedQuantity: l.damagedQuantity ?? 0, unitCost: l.unitCost ?? null,
      })).sort((a, b) => a.lineId.localeCompare(b.lineId)) });
      const previous = await tx.documentEvent.findUnique({ where: { id: request.operationId } });
      if (previous) {
        const payload = previous.payload as unknown as { request: string; event: ReceiptEvent };
        if (previous.tenantId !== context.tenantId || previous.documentId !== order.documentId ||
          previous.eventType !== 'document.received' || payload?.request !== canonical) {
          throw new ConflictException('operationId was already used for a different receipt');
        }
        return { order: await this.mapWithVendorName(order), event: payload.event };
      }
      if (request.complete ? !['partial', 'in_transit'].includes(order.status) : !['approved', 'in_transit', 'partial'].includes(order.status)) {
        throw new BadRequestException(request.complete ? 'Only partially received orders can be completed' : 'Only approved or in-transit orders can be received');
      }
      const lines = await tx.documentLine.findMany({ where: { documentId: order.documentId }, orderBy: { lineNumber: 'asc' } });
      const incoming: ReceiptLine[] = request.complete
        ? lines.filter(l => new Prisma.Decimal(l.quantity).gt(l.receivedQuantity ?? 0)).map(l => ({
            lineId: l.id, quantity: new Prisma.Decimal(l.quantity).minus(l.receivedQuantity ?? 0).toNumber(),
          }))
        : request.lines ?? [];
      if (!incoming.length) throw new BadRequestException('At least one received line is required');

      const seen = new Set<string>();
      const normalized: Array<ReceiptLine & { line: any; productId: string; warehouseId: string; damaged: Prisma.Decimal; unitCost: number; net: Prisma.Decimal }> = [];
      for (const delta of incoming) {
        if (seen.has(delta.lineId) || !Number.isFinite(delta.quantity) || delta.quantity <= 0 ||
          new Prisma.Decimal(delta.quantity).decimalPlaces() > 4) throw new BadRequestException('Invalid receipt quantity or duplicate line');
        seen.add(delta.lineId);
        const line = lines.find(l => l.id === delta.lineId);
        if (!line) throw new NotFoundException('Receipt line not found on purchase order');
        const damaged = new Prisma.Decimal(delta.damagedQuantity ?? 0);
        if (damaged.isNegative() || damaged.decimalPlaces() > 4 || damaged.gt(delta.quantity)) {
          throw new BadRequestException('Damaged quantity must be between zero and the received quantity');
        }
        const unitCost = delta.unitCost ?? Number(line.unitPrice);
        if (!Number.isFinite(unitCost) || unitCost <= 0 || new Prisma.Decimal(unitCost).decimalPlaces() > 4) {
          throw new BadRequestException('Receipt unit cost must be positive with at most four decimals');
        }
        const productId = delta.productId ?? line.productId;
        const warehouseId = delta.warehouseId ?? line.warehouseId;
        if (!productId || !warehouseId) throw new BadRequestException('Every received line requires a product and destination warehouse');
        if (line.productId && productId !== line.productId) throw new BadRequestException('Receipt product must match the ordered product');
        await this.validateResources(tx, context.tenantId, productId, warehouseId);
        const received = new Prisma.Decimal(line.receivedQuantity ?? 0);
        const next = received.plus(delta.quantity);
        if (next.gt(line.quantity)) throw new BadRequestException('Received quantity exceeds the unreceived quantity');
        normalized.push({ ...delta, line, productId, warehouseId, damaged, unitCost, net: new Prisma.Decimal(delta.quantity).minus(damaged) });
      }

      normalized.sort((a, b) => a.productId.localeCompare(b.productId) || a.warehouseId.localeCompare(b.warehouseId) || a.lineId.localeCompare(b.lineId));
      for (const item of normalized) {
        await tx.$queryRaw`SELECT id FROM stock WHERE product_id = ${item.productId}::uuid AND warehouse_id = ${item.warehouseId}::uuid FOR UPDATE`;
      }

      const eventLines: ReceiptEvent['metadata']['lines'] = [];
      for (const item of normalized) {
        const { line, productId, warehouseId, damaged, unitCost, net } = item;
        const received = new Prisma.Decimal(line.receivedQuantity ?? 0);
        const next = received.plus(item.quantity);
        const result = await tx.documentLine.updateMany({
          where: { id: line.id, documentId: order.documentId, quantity: { gte: next }, receivedQuantity: line.receivedQuantity },
          data: { receivedQuantity: line.receivedQuantity === null ? item.quantity : { increment: item.quantity },
            damagedQuantity: { increment: damaged }, productId, warehouseId: line.warehouseId ?? warehouseId },
        });
        if (result.count !== 1) throw new ConflictException('Receipt quantity changed; reload the order');
        line.receivedQuantity = next;

        if (net.gt(0)) {
          await this.applyWeightedAverageCost(tx, context.tenantId, productId, net, unitCost, context.userId, request.operationId);
          await this.inventory.adjustStockInTransaction(tx, {
            tenantId: context.tenantId,
            productId,
            warehouseId,
            type: 'in',
            quantity: net.toNumber(),
            userId: context.userId,
            operationId: `purchase-receipt:${request.operationId}:${line.id}`,
            referenceType: 'purchase_order',
            referenceId: id,
          });
        }
        eventLines.push({ lineId: line.id, productId, warehouseId, quantity: item.quantity,
          damagedQuantity: damaged.toNumber(), unitCost, netQuantity: net.toNumber() });
      }

      const status = lines.every(l => new Prisma.Decimal(l.receivedQuantity ?? 0).gte(l.quantity)) ? 'received' : 'partial';
      const updated = await tx.purchaseOrder.update({ where: { id }, data: { status, receivedAt: status === 'received' ? new Date() : null } });
      const event: ReceiptEvent = { eventType: 'document.received', tenantId: context.tenantId, documentId: id,
        documentType: 'purchase_order', timestamp: new Date().toISOString(), triggeredBy: context.userId,
        metadata: {
          operationId: request.operationId,
          lines: eventLines,
          ...(dispatchGuide ? { dispatchGuide } : {}),
        } };
      await tx.documentEvent.create({ data: { id: request.operationId, tenantId: context.tenantId, documentId: order.documentId,
        eventType: 'document.received', createdById: context.userId, payload: { request: canonical, event } as unknown as Prisma.InputJsonValue } });
      await tx.outboxEvent.create({ data: {
        tenantId: context.tenantId,
        dedupeKey: `purchase-receipt:${request.operationId}`,
        eventType: event.eventType,
        aggregateId: id,
        payload: { event } as unknown as Prisma.InputJsonValue,
      } });
      return { order: await this.mapWithVendorName(updated), event };
    });
  }

  private async applyWeightedAverageCost(
    tx: Prisma.TransactionClient,
    tenantId: string,
    productId: string,
    receivedQuantity: Prisma.Decimal,
    unitCost: number,
    userId: string,
    operationId: string,
  ): Promise<void> {
    const balances = await tx.$queryRaw<Array<{ quantity: number }>>`
      SELECT s.quantity FROM stock s
      JOIN warehouses w ON w.id = s.warehouse_id
      WHERE s.product_id = ${productId}::uuid AND w.tenant_id = ${tenantId}::uuid
      FOR UPDATE OF s`;
    await tx.$queryRaw`SELECT id FROM products WHERE id = ${productId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
    const product = await tx.product.findUniqueOrThrow({
      where: { id: productId },
      select: { costPrice: true, costCurrency: true, conversionFactor: true },
    });
    const conversionFactor = Number(product.conversionFactor ?? 1);
    const receivedQuantityBase = toBaseQuantity(receivedQuantity.toNumber(), conversionFactor);
    const unitCostBase = toBaseUnitCost(unitCost, conversionFactor);
    const currentQuantity = balances.reduce((sum, row) => sum + row.quantity, 0);
    const nextCost = calculateWeightedAverageCost({
      currentQuantity,
      currentCost: Number(product.costPrice ?? 0),
      receivedQuantityBase,
      unitCostBase,
      decimals: getCurrencyDigits(product.costCurrency),
    });
    await tx.product.update({ where: { id: productId }, data: { costPrice: nextCost } });
    await tx.productCostHistory.create({ data: {
      tenantId, productId, unitCost: nextCost, averageCost: nextCost, lastCost: unitCostBase,
      referenceId: operationId, createdById: userId,
    } });
  }

  async transitionOrderStatus(id: string, tenantId: string, expectedStatus: string, status: string): Promise<PurchaseOrder | null> {
    return this.prisma.$transaction(async tx => {
      const changed = await tx.purchaseOrder.updateMany({ where: { id, tenantId, status: expectedStatus }, data: { status } });
      if (!changed.count) return null;
      return this.mapWithVendorName(await tx.purchaseOrder.findUniqueOrThrow({ where: { id } }));
    });
  }

  private async validateResources(tx: Prisma.TransactionClient, tenantId: string, productId: string, warehouseId: string) {
    const product = await tx.product.findFirst({ where: { id: productId, tenantId, isActive: true, deletedAt: null }, select: { id: true } });
    const warehouse = await tx.warehouse.findFirst({ where: { id: warehouseId, tenantId, isActive: true }, select: { id: true } });
    if (!product || !warehouse) throw new BadRequestException('Product and active warehouse must belong to the effective tenant');
  }

  async validateReturnLines(tenantId: string, lines: Array<{ productId: string; warehouseId: string; quantity: number }>): Promise<void> {
    if (!lines.length) throw new BadRequestException('Return lines are required');
    for (const line of lines) {
      if (!Number.isFinite(line.quantity) || line.quantity <= 0) throw new BadRequestException('Return quantities must be positive');
      await this.validateResources(this.prisma, tenantId, line.productId, line.warehouseId);
    }
  }

  async validateOrderLines(tenantId: string, vendorId: string, lines: Array<{ productId: string; warehouseId: string; quantity: number }>): Promise<void> {
    if (!lines.length) throw new BadRequestException('Order lines are required');
    const seen = new Set<string>();
    for (const line of lines) {
      if (!Number.isFinite(line.quantity) || line.quantity <= 0 || new Prisma.Decimal(line.quantity).decimalPlaces() > 4) {
        throw new BadRequestException('Order quantities must be positive with at most four decimals');
      }
      const lineKey = `${line.productId}:${line.warehouseId}`;
      if (seen.has(lineKey)) throw new BadRequestException('Duplicate product and warehouse lines are not allowed');
      seen.add(lineKey);

      const product = await this.prisma.product.findFirst({
        where: { id: line.productId, tenantId, isActive: true, deletedAt: null },
        select: { id: true, primarySupplierId: true, baseUnit: true },
      });
      if (!allowsFractionalQuantity(product?.baseUnit) && !Number.isInteger(line.quantity)) {
        throw new BadRequestException('Order quantities for this product must be whole units');
      }
      const warehouse = await this.prisma.warehouse.findFirst({
        where: { id: line.warehouseId, tenantId, isActive: true },
        select: { id: true },
      });
      if (!product || !warehouse) throw new BadRequestException('Product and active warehouse must belong to the effective tenant');

      const supplierLink = await this.prisma.productSupplier.findFirst({
        where: { productId: line.productId, partnerId: vendorId, isActive: true },
        select: { id: true },
      });
      if (!supplierLink && product.primarySupplierId !== vendorId) {
        throw new BadRequestException('Product is not supplied by the selected vendor');
      }
    }
  }

  async transitionReturnStatus(id: string, tenantId: string, expectedStatus: string, status: string): Promise<PurchaseReturn | null> {
    return this.prisma.$transaction(async tx => {
      const changed = await tx.purchaseReturn.updateMany({ where: { id, tenantId, status: expectedStatus }, data: { status } });
      if (!changed.count) return null;
      return this.mapReturn(await tx.purchaseReturn.findUniqueOrThrow({ where: { id } }));
    });
  }

  async updateLineReceivedQuantity(lineId: string, quantity: number): Promise<void> {
    await this.prisma.documentLine.update({
      where: { id: lineId },
      data: { receivedQuantity: quantity },
    });
  }

  async createInvoice(data: CreatePurchaseInvoiceData): Promise<PurchaseInvoice> {
    const db = data.tx ?? this.prisma;
    const created = await db.purchaseInvoice.create({
      data: {
        tenantId: data.tenantId,
        documentId: data.documentId,
        purchaseOrderId: data.purchaseOrderId,
        vendorId: data.vendorId,
        status: data.status,
        invoiceNumber: data.invoiceNumber,
        controlNumber: data.controlNumber ?? null,
        issueDate: new Date(data.issueDate),
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        currency: data.currency,
        exchangeRate: data.exchangeRate,
        baseCurrency: data.baseCurrency,
        subtotal: data.subtotal,
        taxAmount: data.taxAmount,
        discountAmount: data.discountAmount,
        withholdingAmount: data.withholdingAmount,
        creditFiscalAmount: data.creditFiscalAmount,
        total: data.total,
        paidAmount: 0,
        creditedAmount: 0,
        supplierTaxIdValue: data.supplierTaxIdValue ?? null,
        supplierTaxIdCountry: data.supplierTaxIdCountry ?? null,
        supplierTaxIdType: data.supplierTaxIdType ?? null,
        supplierFiscalCondition: data.supplierFiscalCondition ?? null,
        paymentTerms: data.paymentTerms ?? null,
        matchStatus: data.matchStatus,
        matchDetails: data.matchDetails,
        notes: data.notes ?? null,
        createdById: data.createdById ?? null,
        updatedById: data.updatedById ?? data.createdById ?? null,
        lines: {
          create: data.lines.map((line) => ({
            tenantId: data.tenantId,
            documentLineId: line.documentLineId,
            purchaseOrderLineId: line.purchaseOrderLineId,
            lineNumber: line.lineNumber,
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxRate: line.taxRate,
            discountRate: line.discountRate ?? null,
            discountAmount: line.discountAmount,
            lineTotal: line.lineTotal,
            matchedQuantity: line.matchedQuantity ?? null,
            productId: line.productId ?? null,
            warehouseId: line.warehouseId ?? null,
            unitOfMeasure: line.unitOfMeasure ?? null,
            note: line.note ?? null,
            taxes: {
              create: (line.taxes ?? []).map((tax) => ({
                tenantId: data.tenantId,
                taxType: tax.taxType,
                baseImponible: tax.baseImponible,
                percentage: tax.percentage,
                amount: tax.amount,
                isWithholding: tax.isWithholding,
                isCreditFiscal: tax.isCreditFiscal,
              })),
            },
          })),
        },
      },
      include: { lines: { include: { taxes: true }, orderBy: { lineNumber: 'asc' } } },
    });
    await this.recordInvoiceSupplierPrices(db, data);
    return this.mapInvoice(created);
  }

  private async recordInvoiceSupplierPrices(db: Prisma.TransactionClient, data: CreatePurchaseInvoiceData): Promise<void> {
    for (const line of data.lines) {
      if (!line.productId) continue;
      const record = toInvoiceSupplierPriceInput({
        supplierId: data.vendorId,
        issueDate: data.issueDate,
        currency: data.currency,
        productId: line.productId,
        unitPrice: line.unitPrice,
        userId: data.createdById ?? data.vendorId,
      });
      await db.supplierProductPrice.upsert({
        where: {
          tenantId_supplierId_productId_currency: {
            tenantId: data.tenantId,
            supplierId: record.supplierId,
            productId: record.productId,
            currency: record.currency,
          },
        },
        create: {
          tenantId: data.tenantId,
          supplierId: record.supplierId,
          productId: record.productId,
          currency: record.currency,
          unitCost: record.unitCost,
          validFrom: record.validFrom,
          lastPurchaseDate: record.lastPurchaseDate,
          source: record.source,
          createdBy: record.createdBy,
        },
        update: {
          unitCost: record.unitCost,
          validFrom: record.validFrom,
          lastPurchaseDate: record.lastPurchaseDate,
          source: record.source,
          isActive: true,
        },
      });
    }
  }

  async findInvoicesByTenant(tenantId: string): Promise<PurchaseInvoice[]> {
    const records = await this.prisma.purchaseInvoice.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: { lines: { include: { taxes: true }, orderBy: { lineNumber: 'asc' } } },
    });
    return records.map((record) => this.mapInvoice(record));
  }

  async findInvoiceById(id: string, tx?: Prisma.TransactionClient): Promise<PurchaseInvoice | null> {
    const db = tx ?? this.prisma;
    const record = await db.purchaseInvoice.findFirst({
      where: { id, deletedAt: null },
      include: { lines: { include: { taxes: true }, orderBy: { lineNumber: 'asc' } } },
    });
    return record ? this.mapInvoice(record) : null;
  }

  async findInvoiceLines(invoiceId: string, tenantId?: string, tx?: Prisma.TransactionClient): Promise<PurchaseInvoiceLineData[]> {
    const db = tx ?? this.prisma;
    const lines = await db.purchaseInvoiceLine.findMany({
      where: { invoiceId, ...(tenantId ? { tenantId } : {}) },
      orderBy: { lineNumber: 'asc' },
      include: { taxes: true },
    });
    return lines.map((line) => this.mapInvoiceLine(line));
  }

  async findInvoiceQuantitiesByOrderLines(tenantId: string, lineIds: string[], tx?: Prisma.TransactionClient): Promise<Map<string, number>> {
    if (!lineIds.length) return new Map();
    const db = tx ?? this.prisma;
    const lines = await db.purchaseInvoiceLine.findMany({
      where: { tenantId, purchaseOrderLineId: { in: lineIds } },
      select: { purchaseOrderLineId: true, quantity: true },
    });
    return lines.reduce((map, line) => {
      if (!line.purchaseOrderLineId) return map;
      map.set(line.purchaseOrderLineId, (map.get(line.purchaseOrderLineId) ?? 0) + Number(line.quantity));
      return map;
    }, new Map<string, number>());
  }

  async updateInvoice(
    id: string,
    data: Partial<{
      status: PurchaseInvoiceStatus;
      paidAmount: number;
      creditedAmount: number;
      matchStatus: 'matched' | 'blocked' | null;
      matchDetails: Prisma.InputJsonValue;
      notes: string | null;
      approvedAt: Date | null;
      paidAt: Date | null;
      closedAt: Date | null;
      updatedById: string | null;
    }>,
    tx?: Prisma.TransactionClient,
  ): Promise<PurchaseInvoice> {
    const db = tx ?? this.prisma;
    const updated = await db.purchaseInvoice.update({
      where: { id },
      data,
      include: { lines: { include: { taxes: true }, orderBy: { lineNumber: 'asc' } } },
    });
    return this.mapInvoice(updated);
  }

  async transitionInvoiceStatus(
    id: string,
    tenantId: string,
    expectedStatus: PurchaseInvoiceStatus,
    status: PurchaseInvoiceStatus,
    data: Partial<{
      paidAmount: number;
      creditedAmount: number;
      matchStatus: 'matched' | 'blocked' | null;
      matchDetails: Prisma.InputJsonValue;
      approvedAt: Date | null;
      paidAt: Date | null;
      closedAt: Date | null;
      updatedById: string | null;
    }> = {},
    tx?: Prisma.TransactionClient,
  ): Promise<PurchaseInvoice | null> {
    const db = tx ?? this.prisma;
    const changed = await db.purchaseInvoice.updateMany({
      where: { id, tenantId, status: expectedStatus, deletedAt: null },
      data: { ...data, status },
    });
    if (!changed.count) return null;
    return this.findInvoiceById(id, db);
  }

  async markOrderInvoiced(id: string, tenantId: string, tx?: Prisma.TransactionClient): Promise<PurchaseOrder | null> {
    const db = tx ?? this.prisma;
    await db.purchaseOrder.updateMany({
      where: { id, tenantId, status: { in: ['partial', 'received'] } },
      data: { status: 'invoiced', invoicedAt: new Date() },
    });
    const order = await db.purchaseOrder.findFirst({ where: { id, tenantId } });
    return order ? this.mapWithVendorName(order) : null;
  }

  async markOrderClosed(id: string, tenantId: string, tx?: Prisma.TransactionClient): Promise<PurchaseOrder | null> {
    const db = tx ?? this.prisma;
    await db.purchaseOrder.updateMany({
      where: { id, tenantId, status: 'invoiced' },
      data: { status: 'closed', closedAt: new Date() },
    });
    const order = await db.purchaseOrder.findFirst({ where: { id, tenantId } });
    return order ? this.mapWithVendorName(order) : null;
  }

  async hasOpenInvoicesForOrder(tenantId: string, purchaseOrderId: string): Promise<boolean> {
    const count = await this.prisma.purchaseInvoice.count({
      where: {
        tenantId,
        purchaseOrderId,
        deletedAt: null,
        status: { notIn: ['closed', 'cancelled'] },
      },
    });
    return count > 0;
  }

  async appendOutboxEvent(event: OutboxEventData, tx?: Prisma.TransactionClient): Promise<void> {
    const db = tx ?? this.prisma;
    await db.outboxEvent.upsert({
      where: { dedupeKey: event.dedupeKey },
      create: event,
      update: {},
    });
  }
}
