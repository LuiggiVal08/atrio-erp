import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IPurchasingRepository, PURCHASING_REPOSITORY } from '../domain/purchasing.repository.interface';
import { PurchaseInvoice, PurchaseInvoiceStatus } from '../domain/purchase-invoice.entity';
import { purchaseInvoiceStateMachine } from '../domain/purchase-invoice-state-machine';
import { CreateDocumentUseCase } from '@/modules/document-engine/application/create-document.use-case';
import { DocumentType } from '@/modules/document-engine/domain/document.entity';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { AuditService } from '@/common/audit/audit.service';
import { CashMovementService } from '@/modules/cash-payments/application/cash-movement.service';
import { PurchasingFxService } from './purchasing-fx.service';
import { ThreeWayMatchService, type InvoiceLineForMatch } from './three-way-match.service';

export interface CreatePurchaseInvoiceLineTaxInput {
  taxType: string;
  baseImponible: number;
  percentage: number;
  amount: number;
  isWithholding?: boolean;
  isCreditFiscal?: boolean;
}

export interface CreatePurchaseInvoiceLineInput extends InvoiceLineForMatch {
  description?: string;
  discountRate?: number;
  discountAmount?: number;
  lineTotal: number;
  productId?: string;
  warehouseId?: string;
  unitOfMeasure?: string;
  note?: string;
}

export interface CreatePurchaseInvoiceInput {
  purchaseOrderId: string;
  invoiceNumber: string;
  controlNumber?: string;
  issueDate: string;
  dueDate?: string;
  currency: string;
  manualRate?: number;
  rateReason?: string;
  baseCurrency?: string;
  subtotal: number;
  taxAmount: number;
  discountAmount?: number;
  withholdingAmount?: number;
  total: number;
  supplierTaxIdValue?: string;
  supplierTaxIdCountry?: string;
  supplierTaxIdType?: string;
  supplierFiscalCondition?: string;
  paymentTerms?: string;
  notes?: string;
  lines: CreatePurchaseInvoiceLineInput[];
}

export interface InvoiceActorContext {
  tenantId: string;
  userId: string;
  permissions: string[];
  varianceReason?: string;
}

export interface PayPurchaseInvoiceInput {
  cashRegisterId: string;
  amount: number;
  currency: string;
  paymentReference: string;
}

export interface CreditPurchaseInvoiceInput {
  amount: number;
  reason: string;
}

@Injectable()
export class PurchaseInvoiceService {
  constructor(
    @Inject(PURCHASING_REPOSITORY) private readonly repo: IPurchasingRepository,
    private readonly createDocument: CreateDocumentUseCase,
    private readonly prisma: PrismaService,
    private readonly fx: PurchasingFxService,
    private readonly match: ThreeWayMatchService,
    private readonly cashMovements: CashMovementService,
    private readonly audit: AuditService,
  ) {}

  private normalizeCurrency(currency?: string): string {
    return !currency || currency === 'VED' ? 'VES' : currency.toUpperCase();
  }

  private round(value: number, places = 2): number {
    const factor = 10 ** places;
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  private assertTransition(from: PurchaseInvoiceStatus, to: PurchaseInvoiceStatus): void {
    if (!purchaseInvoiceStateMachine.canTransition(from, to)) {
      throw new BadRequestException(`Cannot transition purchase invoice from ${from} to ${to}`);
    }
  }

  private async getInvoice(id: string, tenantId: string): Promise<PurchaseInvoice> {
    const invoice = await this.repo.findInvoiceById(id);
    if (!invoice || invoice.tenantId !== tenantId) throw new NotFoundException('Purchase invoice not found');
    return invoice;
  }

  private async appendEvent(
    eventType: string,
    invoice: PurchaseInvoice,
    actor: InvoiceActorContext,
    payload: Record<string, unknown>,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await this.repo.appendOutboxEvent({
      tenantId: actor.tenantId,
      dedupeKey: `${eventType}:${invoice.id}`,
      eventType,
      aggregateId: invoice.id,
      payload: {
        event: {
          eventType,
          tenantId: actor.tenantId,
          aggregateId: invoice.id,
          purchaseOrderId: invoice.purchaseOrderId,
          vendorId: invoice.vendorId,
          timestamp: new Date().toISOString(),
          triggeredBy: actor.userId,
          ...payload,
        },
      } as unknown as Prisma.InputJsonValue,
    }, tx);
  }

  async create(data: CreatePurchaseInvoiceInput, actor: InvoiceActorContext) {
    const order = await this.repo.findOrderById(data.purchaseOrderId);
    if (!order || order.tenantId !== actor.tenantId) throw new NotFoundException('Purchase order not found');

    const currency = this.normalizeCurrency(data.currency);
    const fx = await this.fx.resolve({
      tenantId: actor.tenantId,
      currency,
      manualRate: data.manualRate,
      rateReason: data.rateReason,
    });
    const baseCurrency = this.normalizeCurrency(fx.baseCurrency ?? data.baseCurrency);
    const baseTotal = this.round(new Prisma.Decimal(data.total).mul(new Prisma.Decimal(fx.exchangeRate.toString())).toNumber());

    const document = await this.createDocument.execute({
      documentType: DocumentType.PURCHASE_INVOICE,
      currency,
      notes: data.notes,
      lines: data.lines.map((line, index) => {
        const nonWithholdingTax = line.taxes?.find((tax) => !tax.isWithholding && tax.taxType === 'IVA_DEBIT');
        return {
          description: line.description ?? `Purchase invoice line ${index + 1}`,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          taxRate: line.taxRate ?? Number(nonWithholdingTax?.percentage ?? 0),
          discountRate: line.discountRate,
          productId: line.productId,
          warehouseId: line.warehouseId,
          unitOfMeasure: line.unitOfMeasure,
          note: line.note,
        };
      }),
    }, { tenantId: actor.tenantId, userId: actor.userId });

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${order.id}::uuid AND tenant_id = ${actor.tenantId}::uuid FOR UPDATE`;
      const match = await this.match.evaluate({
        tenantId: actor.tenantId,
        orderId: order.id,
        lines: data.lines,
        permissions: actor.permissions,
        varianceReason: actor.varianceReason,
        tx,
      });
      const orderLines = await this.repo.findOrderLines(order.id, actor.tenantId, tx);

      const invoice = await this.repo.createInvoice({
        tenantId: actor.tenantId,
        documentId: document.id,
        purchaseOrderId: order.id,
        vendorId: order.vendorId,
        status: 'pending',
        invoiceNumber: data.invoiceNumber,
        controlNumber: data.controlNumber ?? null,
        issueDate: data.issueDate,
        dueDate: data.dueDate ?? null,
        currency,
        exchangeRate: fx.exchangeRate,
        baseCurrency,
        baseTotal,
        subtotal: data.subtotal,
        taxAmount: data.taxAmount,
        discountAmount: data.discountAmount ?? 0,
        withholdingAmount: data.withholdingAmount ?? 0,
        creditFiscalAmount: match.creditFiscalAmount,
        total: data.total,
        supplierTaxIdValue: data.supplierTaxIdValue ?? null,
        supplierTaxIdCountry: data.supplierTaxIdCountry ?? null,
        supplierTaxIdType: data.supplierTaxIdType ?? null,
        supplierFiscalCondition: data.supplierFiscalCondition ?? null,
        paymentTerms: data.paymentTerms ?? null,
        matchStatus: match.matchStatus,
        matchDetails: match.matchDetails,
        notes: data.notes ?? null,
        createdById: actor.userId,
        updatedById: actor.userId,
        lines: data.lines.map((line, index) => {
          const orderLine = orderLines.find((candidate) => candidate.lineId === line.documentLineId);
          return {
            documentLineId: line.documentLineId,
            purchaseOrderLineId: line.documentLineId,
            lineNumber: index + 1,
            description: line.description ?? orderLine?.description ?? `Purchase invoice line ${index + 1}`,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxRate: line.taxRate ?? Number(line.taxes?.find((tax) => !tax.isWithholding)?.percentage ?? 0),
            discountRate: line.discountRate ?? null,
            discountAmount: line.discountAmount ?? 0,
            lineTotal: line.lineTotal,
            matchedQuantity: line.quantity,
            productId: line.productId ?? orderLine?.productId ?? null,
            warehouseId: line.warehouseId ?? orderLine?.warehouseId ?? null,
            unitOfMeasure: line.unitOfMeasure ?? orderLine?.unitOfMeasure ?? null,
            note: line.note ?? orderLine?.note ?? null,
            taxes: (line.taxes ?? []).map((tax) => ({
              taxType: tax.taxType,
              baseImponible: tax.baseImponible ?? 0,
              percentage: tax.percentage,
              amount: tax.amount,
              isWithholding: Boolean(tax.isWithholding),
              isCreditFiscal: Boolean(tax.isCreditFiscal || (tax.taxType === 'IVA_DEBIT' && !tax.isWithholding)),
            })),
          };
        }),
        tx,
      });

      await this.repo.markOrderInvoiced(order.id, actor.tenantId, tx);
      await this.appendEvent('purchase.invoice.created', invoice, actor, {
        status: invoice.status,
        matchStatus: invoice.matchStatus,
        total: invoice.total,
      }, tx);
      return invoice;
    }, { isolationLevel: 'Serializable' });
  }

  async findAll(tenantId: string) {
    return this.repo.findInvoicesByTenant(tenantId);
  }

  async findById(id: string, tenantId: string) {
    return this.getInvoice(id, tenantId);
  }

  async approve(id: string, actor: InvoiceActorContext) {
    const invoice = await this.getInvoice(id, actor.tenantId);
    this.assertTransition(invoice.status, 'matched');
    const lines = await this.repo.findInvoiceLines(id, actor.tenantId);
    const match = await this.match.evaluate({
      tenantId: actor.tenantId,
      orderId: invoice.purchaseOrderId,
      lines: lines.map((line) => ({
        documentLineId: line.documentLineId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        taxRate: line.taxRate,
        taxes: line.taxes,
      })),
      permissions: actor.permissions,
      varianceReason: actor.varianceReason,
    });

    return this.prisma.$transaction(async (tx) => {
      const updated = await this.repo.transitionInvoiceStatus(id, actor.tenantId, 'pending', 'matched', {
        matchStatus: 'matched',
        matchDetails: {
          ...(match.matchDetails as unknown as Record<string, unknown>),
          approvedVariances: match.variances.map((variance) => ({
            ...variance,
            reason: actor.varianceReason ?? null,
            approvedBy: actor.userId,
          })),
        } as unknown as Prisma.InputJsonValue,
        approvedAt: new Date(),
        updatedById: actor.userId,
      }, tx);
      if (!updated) throw new ConflictException('Purchase invoice status changed; reload and retry');
      await this.appendEvent('purchase.invoice.matched', updated, actor, {
        approvedVariances: match.variances,
      }, tx);
      await this.audit.log({
        tenantId: actor.tenantId,
        userId: actor.userId,
        action: 'PURCHASE_INVOICE_MATCH',
        entityType: 'PurchaseInvoice',
        entityId: updated.id,
        resource: 'purchasing/invoices',
        before: { status: invoice.status, matchStatus: invoice.matchStatus },
        after: { status: updated.status, matchStatus: updated.matchStatus },
        tx,
      });
      return updated;
    }, { isolationLevel: 'Serializable' });
  }

  async recordPayment(id: string, data: PayPurchaseInvoiceInput, actor: InvoiceActorContext) {
    const invoice = await this.getInvoice(id, actor.tenantId);
    this.assertTransition(invoice.status, 'partially_paid');
    const currency = this.normalizeCurrency(data.currency);
    if (currency !== this.normalizeCurrency(invoice.currency)) {
      throw new BadRequestException('Payment currency must match the purchase invoice currency');
    }
    if (invoice.balance <= 0) throw new BadRequestException('Purchase invoice has no outstanding balance');
    if (data.amount > invoice.balance) throw new BadRequestException('Payment exceeds the purchase invoice balance');

    await this.cashMovements.registerPurchaseInvoiceOutflow({
      tenantId: actor.tenantId,
      cashRegisterId: data.cashRegisterId,
      invoiceId: invoice.id,
      userId: actor.userId,
      currency,
      amount: data.amount,
      paymentReference: data.paymentReference,
    }, async (tx) => {
      await tx.$queryRaw`SELECT id FROM purchase_invoices WHERE id = ${invoice.id}::uuid AND tenant_id = ${actor.tenantId}::uuid FOR UPDATE`;
      const current = await this.repo.findInvoiceById(invoice.id, tx);
      if (!current || current.status === 'paid' || current.status === 'closed') return;
      const paidAmount = this.round(current.paidAmount + data.amount);
      const settled = paidAmount >= this.round(current.total - current.creditedAmount);
      const status: PurchaseInvoiceStatus = settled ? 'paid' : 'partially_paid';
      this.assertTransition(current.status, status);
      const updated = await this.repo.transitionInvoiceStatus(invoice.id, actor.tenantId, current.status, status, {
        paidAmount,
        paidAt: settled ? new Date() : null,
        updatedById: actor.userId,
      }, tx);
      if (!updated) throw new ConflictException('Purchase invoice status changed; reload and retry');
      await this.appendEvent(settled ? 'purchase.invoice.paid' : 'purchase.invoice.payment-recorded', updated, actor, {
        amount: data.amount,
        paidAmount,
        balance: updated.balance,
        paymentReference: data.paymentReference,
      }, tx);
      await this.audit.log({
        tenantId: actor.tenantId,
        userId: actor.userId,
        action: 'PURCHASE_INVOICE_PAYMENT',
        entityType: 'PurchaseInvoice',
        entityId: updated.id,
        resource: 'purchasing/invoices',
        before: { paidAmount: current.paidAmount, status: current.status },
        after: { paidAmount, status: updated.status },
        tx,
      });
    });

    return this.getInvoice(id, actor.tenantId);
  }

  async applyCredit(id: string, data: CreditPurchaseInvoiceInput, actor: InvoiceActorContext) {
    const invoice = await this.getInvoice(id, actor.tenantId);
    if (!['matched', 'partially_paid'].includes(invoice.status)) {
      throw new BadRequestException('Only open purchase invoices can receive supplier credits');
    }
    if (!Number.isFinite(data.amount) || data.amount <= 0) throw new BadRequestException('Credit amount must be positive');
    if (data.amount > invoice.balance) throw new BadRequestException('Credit exceeds the purchase invoice balance');

    return this.prisma.$transaction(async (tx) => {
      const creditedAmount = this.round(invoice.creditedAmount + data.amount);
      const settled = creditedAmount >= this.round(invoice.total - invoice.paidAmount);
      const status: PurchaseInvoiceStatus = settled ? 'paid' : 'partially_paid';
      this.assertTransition(invoice.status, status);
      const updated = await this.repo.transitionInvoiceStatus(id, actor.tenantId, invoice.status, status, {
        creditedAmount,
        paidAt: settled ? new Date() : null,
        updatedById: actor.userId,
      }, tx);
      if (!updated) throw new ConflictException('Purchase invoice status changed; reload and retry');
      await this.appendEvent('purchase.invoice.credited', updated, actor, {
        amount: data.amount,
        reason: data.reason,
        creditedAmount,
        balance: updated.balance,
      }, tx);
      await this.audit.log({
        tenantId: actor.tenantId,
        userId: actor.userId,
        action: 'PURCHASE_INVOICE_PAYMENT',
        entityType: 'PurchaseInvoice',
        entityId: updated.id,
        resource: 'purchasing/invoices',
        before: { creditedAmount: invoice.creditedAmount, status: invoice.status },
        after: { creditedAmount, status: updated.status },
        tx,
      });
      return updated;
    }, { isolationLevel: 'Serializable' });
  }

  async close(id: string, actor: InvoiceActorContext) {
    const invoice = await this.getInvoice(id, actor.tenantId);
    this.assertTransition(invoice.status, 'closed');

    return this.prisma.$transaction(async (tx) => {
      const updated = await this.repo.transitionInvoiceStatus(id, actor.tenantId, 'paid', 'closed', {
        closedAt: new Date(),
        updatedById: actor.userId,
      }, tx);
      if (!updated) throw new ConflictException('Purchase invoice status changed; reload and retry');
      const hasOpen = await this.repo.hasOpenInvoicesForOrder(actor.tenantId, invoice.purchaseOrderId);
      if (!hasOpen) await this.repo.markOrderClosed(invoice.purchaseOrderId, actor.tenantId, tx);
      await this.appendEvent('purchase.invoice.closed', updated, actor, {}, tx);
      await this.audit.log({
        tenantId: actor.tenantId,
        userId: actor.userId,
        action: 'PURCHASE_INVOICE_CLOSE',
        entityType: 'PurchaseInvoice',
        entityId: updated.id,
        resource: 'purchasing/invoices',
        before: { status: invoice.status },
        after: { status: updated.status, closedAt: updated.closedAt },
        tx,
      });
      return updated;
    }, { isolationLevel: 'Serializable' });
  }

  async cancel(id: string, reason: string, actor: InvoiceActorContext) {
    const invoice = await this.getInvoice(id, actor.tenantId);
    this.assertTransition(invoice.status, 'cancelled');
    return this.prisma.$transaction(async (tx) => {
      const updated = await this.repo.transitionInvoiceStatus(id, actor.tenantId, invoice.status, 'cancelled', {
        updatedById: actor.userId,
      }, tx);
      if (!updated) throw new ConflictException('Purchase invoice status changed; reload and retry');
      await this.appendEvent('purchase.invoice.cancelled', updated, actor, { reason }, tx);
      return updated;
    }, { isolationLevel: 'Serializable' });
  }
}
