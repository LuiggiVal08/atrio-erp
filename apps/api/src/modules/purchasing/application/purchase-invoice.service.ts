import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AuditService } from '@/common/audit/audit.service';
import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CashMovementService } from '@/modules/cash-payments/application/cash-movement.service';
import { PaymentLineService } from '@/modules/cash-payments/application/payment-line.service';
import {
  PaymentRateService,
  type ResolvedPaymentRate,
} from '@/modules/cash-payments/application/payment-rate.service';
import { CreateDocumentUseCase } from '@/modules/document-engine/application/create-document.use-case';
import {
  DocumentType,
  canonicalDocumentLineTaxRate,
} from '@/modules/document-engine/domain/document.entity';
import { CurrencyConfigService } from '@/modules/localization/application/currency-config.service';

import { purchaseInvoiceStateMachine } from '../domain/purchase-invoice-state-machine';
import { PurchaseInvoice, PurchaseInvoiceStatus } from '../domain/purchase-invoice.entity';
import {
  IPurchasingRepository,
  PURCHASING_REPOSITORY,
} from '../domain/purchasing.repository.interface';
import { PurchasingFxService } from './purchasing-fx.service';
import {
  SupplierPaymentPolicyService,
  type ResolvedSupplierPaymentPolicy,
} from './supplier-payment-policy.service';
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
  supplierAcceptedCurrency?: boolean;
  manualRate?: number;
  rateReason?: string;
  approvedByUserId?: string | null;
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
  operationId?: string;
  lines: CreatePurchaseInvoiceLineInput[];
}

export interface InvoiceActorContext {
  tenantId: string;
  userId: string;
  permissions: string[];
  varianceReason?: string;
}

export interface PayPurchaseInvoiceInput {
  cashRegisterId?: string;
  cashSessionId?: string;
  bankAccountId?: string;
  amount: number;
  currency: string;
  paymentReference: string;
  paymentMethod: string;
  exchangeRate?: number;
  currencyRateId?: string;
  rateReason?: string;
}

interface ResolvedPurchasePaymentRate {
  exchangeRate: number;
  exchangeRateForDestination: number;
  baseAmount: number;
  baseCurrency: string;
  appliedDocumentAmount: number;
  currencyRateId: string | null;
  rateReason: string | null;
  igtfAmount: number;
  igtfBaseAmount: number;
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
    private readonly paymentLines: PaymentLineService,
    private readonly audit: AuditService,
    @Optional() private readonly rates?: PaymentRateService,
    @Optional() private readonly supplierPolicies?: SupplierPaymentPolicyService,
    @Optional() private readonly currencyConfig?: CurrencyConfigService,
    @Optional() private readonly idempotency?: OperationIdempotencyService,
  ) {}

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
    if (!invoice || invoice.tenantId !== tenantId)
      throw new NotFoundException('Purchase invoice not found');
    return invoice;
  }

  private async appendEvent(
    eventType: string,
    invoice: PurchaseInvoice,
    actor: InvoiceActorContext,
    payload: Record<string, unknown>,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await this.repo.appendOutboxEvent(
      {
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
      },
      tx,
    );
  }

  async create(data: CreatePurchaseInvoiceInput, actor: InvoiceActorContext) {
    if (data.manualRate != null) {
      throw new BadRequestException(
        'manualRate is not allowed on supplier invoices; use the official exchange rate',
      );
    }
    const { operationId, ...payload } = data;
    const claim =
      operationId && this.idempotency
        ? {
            tenantId: actor.tenantId,
            operationType: 'purchase_invoice.create',
            operationId,
            payloadHash: OperationIdempotencyService.hashPayload(payload),
          }
        : null;
    if (claim) {
      const { replay, resultRef } = await this.idempotency!.claim(claim);
      if (replay) {
        if (!resultRef) throw new ConflictException('operationId is still being processed');
        const cached = OperationIdempotencyService.parseResult<any>(resultRef);
        if (cached) return cached;
        const replayed = await this.repo.findInvoiceById(resultRef);
        if (replayed?.tenantId === actor.tenantId) return replayed;
        throw new ConflictException('operationId was already used for a different result');
      }
    }

    const order = await this.repo.findOrderById(data.purchaseOrderId);
    if (!order || order.tenantId !== actor.tenantId)
      throw new NotFoundException('Purchase order not found');

    const currency = normalizeCurrency(data.currency);
    const supplierAcceptedCurrency =
      currency !== normalizeCurrency(order.currency) && Boolean(data.supplierAcceptedCurrency);
    if (currency !== normalizeCurrency(order.currency) && !supplierAcceptedCurrency) {
      throw new BadRequestException(
        'Supplier acceptance is required for an invoice in a different currency',
      );
    }
    const fx = await this.fx.resolve({
      tenantId: actor.tenantId,
      currency,
      manualRate: data.manualRate,
      rateReason: data.rateReason,
      approvedByUserId: data.approvedByUserId,
    });
    const baseCurrency = normalizeCurrency(fx.baseCurrency ?? data.baseCurrency);
    if (baseCurrency !== normalizeCurrency(order.baseCurrency ?? order.currency)) {
      throw new BadRequestException('Purchase order and invoice must use the same base currency');
    }
    const baseTotal = this.round(
      new Prisma.Decimal(data.total).mul(new Prisma.Decimal(fx.exchangeRate.toString())).toNumber(),
    );

    const document = await this.createDocument.execute(
      {
        documentType: DocumentType.PURCHASE_INVOICE,
        currency,
        notes: data.notes,
        lines: data.lines.map((line, index) => {
          const taxes = (line.taxes ?? []).map((tax) => ({
            taxType: tax.taxType,
            percentage: Number(tax.percentage),
            isWithholding: Boolean(tax.isWithholding),
          }));
          return {
            description: line.description ?? `Purchase invoice line ${index + 1}`,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxRate: canonicalDocumentLineTaxRate(line.taxRate, taxes),
            taxes,
            discountRate: line.discountRate,
            productId: line.productId,
            warehouseId: line.warehouseId,
            unitOfMeasure: line.unitOfMeasure,
            note: line.note,
          };
        }),
      },
      { tenantId: actor.tenantId, userId: actor.userId },
    );

    const invoice = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${order.id}::uuid AND tenant_id = ${actor.tenantId}::uuid FOR UPDATE`;
        const match = await this.match.evaluate({
          tenantId: actor.tenantId,
          orderId: order.id,
          invoiceCurrency: currency,
          invoiceBaseCurrency: baseCurrency,
          invoiceExchangeRate: Number(fx.exchangeRate.toString()),
          supplierAcceptedCurrency,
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
          supplierAcceptedCurrency,
          supplierCurrencyAcceptedAt: supplierAcceptedCurrency ? new Date() : null,
          supplierCurrencyAcceptedByUserId: supplierAcceptedCurrency ? actor.userId : null,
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
            const orderLineId = line.purchaseOrderLineId ?? line.lineId ?? line.documentLineId;
            const orderLine = orderLines.find((candidate) => candidate.lineId === orderLineId);
            const invoiceDocumentLine =
              document.lines?.find((candidate) => candidate.lineNumber === index + 1) ??
              document.lines?.[index];
            return {
              documentLineId: invoiceDocumentLine?.id ?? line.documentLineId,
              purchaseOrderLineId: orderLine?.lineId ?? orderLineId,
              lineNumber: index + 1,
              description:
                line.description ?? orderLine?.description ?? `Purchase invoice line ${index + 1}`,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              taxRate: canonicalDocumentLineTaxRate(
                line.taxRate,
                (line.taxes ?? []).map((tax) => ({
                  taxType: tax.taxType,
                  percentage: Number(tax.percentage),
                  isWithholding: Boolean(tax.isWithholding),
                })),
              ),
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
                isCreditFiscal: Boolean(
                  tax.isCreditFiscal || (tax.taxType === 'IVA_DEBIT' && !tax.isWithholding),
                ),
              })),
            };
          }),
          tx,
        });

        if (supplierAcceptedCurrency) {
          await this.audit.log({
            tenantId: actor.tenantId,
            userId: actor.userId,
            action: 'PURCHASE_INVOICE_CURRENCY_ACCEPTANCE',
            entityType: 'PurchaseInvoice',
            entityId: invoice.id,
            resource: 'purchasing/invoices',
            before: { orderCurrency: order.currency, invoiceCurrency: currency },
            after: {
              supplierAcceptedCurrency: true,
              acceptedAt: invoice.supplierCurrencyAcceptedAt,
              acceptedByUserId: actor.userId,
              exchangeRate: invoice.exchangeRate,
              baseCurrency,
            },
            tx,
          });
        }
        await this.appendEvent(
          'purchase.invoice.created',
          invoice,
          actor,
          {
            status: invoice.status,
            matchStatus: invoice.matchStatus,
            total: invoice.total,
            supplierAcceptedCurrency,
          },
          tx,
        );
        return invoice;
      },
      { isolationLevel: 'Serializable' },
    );
    if (claim) await this.idempotency!.complete(claim, invoice.id);
    return invoice;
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

    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${invoice.purchaseOrderId}::uuid
        AND tenant_id = ${actor.tenantId}::uuid FOR UPDATE`;
        const current = await this.repo.findInvoiceById(id, tx);
        if (!current) throw new NotFoundException('Purchase invoice not found');
        this.assertTransition(current.status, 'matched');
        const lines = await this.repo.findInvoiceLines(id, actor.tenantId, tx);
        const match = await this.match.evaluate({
          tenantId: actor.tenantId,
          orderId: current.purchaseOrderId,
          invoiceCurrency: current.currency,
          invoiceBaseCurrency: current.baseCurrency,
          invoiceExchangeRate: current.exchangeRate,
          supplierAcceptedCurrency: current.supplierAcceptedCurrency,
          excludeInvoiceId: current.id,
          lines: lines.map((line) => ({
            documentLineId: line.purchaseOrderLineId ?? line.documentLineId,
            purchaseOrderLineId: line.purchaseOrderLineId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            discountRate: line.discountRate,
            discountAmount: line.discountAmount,
            taxRate: line.taxRate,
            taxes: line.taxes,
          })),
          permissions: actor.permissions,
          varianceReason: actor.varianceReason,
          tx,
        });
        const updated = await this.repo.transitionInvoiceStatus(
          id,
          actor.tenantId,
          'pending',
          'matched',
          {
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
          },
          tx,
        );
        if (!updated)
          throw new ConflictException('Purchase invoice status changed; reload and retry');
        await this.repo.markOrderInvoiced(current.purchaseOrderId, actor.tenantId, tx);
        await this.appendEvent(
          'purchase.invoice.matched',
          updated,
          actor,
          {
            approvedVariances: match.variances,
          },
          tx,
        );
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
      },
      { isolationLevel: 'Serializable' },
    );
  }

  async recordPayment(id: string, data: PayPurchaseInvoiceInput, actor: InvoiceActorContext) {
    if (Boolean(data.bankAccountId) === Boolean(data.cashRegisterId)) {
      throw new BadRequestException(
        'Purchase invoice payments require exactly one destination: cash register or bank account',
      );
    }
    const invoice = await this.getInvoice(id, actor.tenantId);
    this.assertTransition(invoice.status, 'partially_paid');
    const currency = normalizeCurrency(data.currency);
    const branchId = await this.resolvePaymentBranchId(data, actor.tenantId);
    if (this.currencyConfig) {
      await this.currencyConfig.assertCurrencyEnabled(actor.tenantId, currency, branchId);
    }
    const policy = await this.resolvePaymentPolicy(
      actor.tenantId,
      invoice.vendorId,
      normalizeCurrency(invoice.currency),
      currency,
      branchId,
    );
    this.assertPolicyAllowsPayment(policy, invoice, currency, data);
    if (invoice.balance <= 0)
      throw new BadRequestException('Purchase invoice has no outstanding balance');

    const rate = await this.resolvePurchasePaymentRate(invoice, data, policy, branchId);
    if (rate.appliedDocumentAmount <= 0) {
      throw new BadRequestException('The payment does not cover any invoice amount');
    }
    if (rate.appliedDocumentAmount > invoice.balance + 0.01) {
      throw new BadRequestException('Payment exceeds the purchase invoice balance');
    }
    const destination = await this.resolveDestinationCurrencyAndAmount(actor.tenantId, data, rate);
    const resolvedRate = {
      exchangeRate: rate.exchangeRateForDestination,
      destinationAmount: destination.amount,
      currencyRateId: rate.currencyRateId,
      rateReason: rate.rateReason,
      igtfAmount: rate.igtfAmount,
      igtfBaseAmount: rate.igtfBaseAmount,
      appliedDocumentAmount: rate.appliedDocumentAmount,
    };

    const finalize = async (tx: Prisma.TransactionClient) => {
      await tx.$queryRaw`SELECT id FROM purchase_invoices WHERE id = ${invoice.id}::uuid AND tenant_id = ${actor.tenantId}::uuid FOR UPDATE`;
      const current = await this.repo.findInvoiceById(invoice.id, tx);
      if (!current || current.status === 'paid' || current.status === 'closed') return;
      const paidAmount = this.round(current.paidAmount + rate.appliedDocumentAmount);
      const settled = paidAmount >= this.round(current.total - current.creditedAmount) - 0.01;
      const status: PurchaseInvoiceStatus = settled ? 'paid' : 'partially_paid';
      this.assertTransition(current.status, status);
      const updated = await this.repo.transitionInvoiceStatus(
        invoice.id,
        actor.tenantId,
        current.status,
        status,
        {
          paidAmount,
          paidAt: settled ? new Date() : null,
          updatedById: actor.userId,
        },
        tx,
      );
      if (!updated)
        throw new ConflictException('Purchase invoice status changed; reload and retry');
      await this.appendEvent(
        settled ? 'purchase.invoice.paid' : 'purchase.invoice.payment-recorded',
        updated,
        actor,
        {
          amount: data.amount,
          currency,
          exchangeRate: rate.exchangeRate,
          igtfAmount: rate.igtfAmount,
          appliedDocumentAmount: rate.appliedDocumentAmount,
          paidAmount,
          balance: updated.balance,
          paymentReference: data.paymentReference,
          paymentMethod: data.paymentMethod,
          bankAccountId: data.bankAccountId,
          settlementMode: policy.settlementMode,
          rateBasis: policy.rateBasis,
        },
        tx,
      );
      await this.paymentLines.record({
        tenantId: actor.tenantId,
        documentType: 'purchase_invoice',
        documentId: invoice.id,
        cashSessionId: data.cashSessionId ?? null,
        cashRegisterId: data.cashRegisterId ?? null,
        tx,
        lines: [
          {
            method: data.paymentMethod,
            destinationType: data.bankAccountId ? 'BANK_ACCOUNT' : 'CASH_DRAWER',
            destinationId: data.bankAccountId ?? data.cashRegisterId ?? null,
            currency,
            amount: data.amount,
            exchangeRate: rate.exchangeRate,
            baseAmount: rate.baseAmount,
            appliedDocumentAmount: rate.appliedDocumentAmount,
            currencyRateId: rate.currencyRateId,
            rateReason: rate.rateReason,
            igtfAmount: rate.igtfAmount,
            igtfBaseAmount: rate.igtfBaseAmount,
            paymentReference: data.paymentReference,
          },
        ],
      });
      await this.audit.log({
        tenantId: actor.tenantId,
        userId: actor.userId,
        action: 'PURCHASE_INVOICE_PAYMENT',
        entityType: 'PurchaseInvoice',
        entityId: updated.id,
        resource: 'purchasing/invoices',
        before: { paidAmount: current.paidAmount, status: current.status },
        after: {
          paidAmount,
          status: updated.status,
          paymentCurrency: currency,
          exchangeRate: rate.exchangeRate,
          appliedDocumentAmount: rate.appliedDocumentAmount,
          igtfAmount: rate.igtfAmount,
        },
        tx,
      });
    };

    if (data.bankAccountId) {
      await this.cashMovements.registerPurchaseInvoiceBankOutflow(
        {
          tenantId: actor.tenantId,
          bankAccountId: data.bankAccountId,
          invoiceId: invoice.id,
          userId: actor.userId,
          currency,
          amount: data.amount,
          paymentReference: data.paymentReference,
          paymentMethod: data.paymentMethod,
          resolvedRate,
        },
        finalize,
      );
    } else {
      await this.cashMovements.registerPurchaseInvoiceOutflow(
        {
          tenantId: actor.tenantId,
          cashRegisterId: data.cashRegisterId!,
          cashSessionId: data.cashSessionId,
          invoiceId: invoice.id,
          userId: actor.userId,
          currency,
          amount: data.amount,
          paymentReference: data.paymentReference,
          paymentMethod: data.paymentMethod,
          resolvedRate,
        },
        finalize,
      );
    }

    return this.getInvoice(id, actor.tenantId);
  }

  private defaultPaymentPolicy(
    currency: string,
    invoiceBaseCurrency: string,
  ): ResolvedSupplierPaymentPolicy {
    return {
      currency,
      settlementMode: 'SAME_AS_INVOICE',
      rateBasis: 'INVOICE_RATE',
      appliesIgtf: currency !== invoiceBaseCurrency,
      requiresRateReason: false,
      isDefault: true,
    };
  }

  private async resolvePaymentPolicy(
    tenantId: string,
    partnerId: string,
    referenceCurrency: string,
    paymentCurrency: string,
    branchId: string | null,
  ): Promise<ResolvedSupplierPaymentPolicy> {
    if (!this.supplierPolicies) return this.defaultPaymentPolicy(referenceCurrency, 'VES');
    return this.supplierPolicies.resolve(
      tenantId,
      partnerId,
      referenceCurrency,
      paymentCurrency,
      branchId,
    );
  }

  private async resolvePaymentBranchId(data: PayPurchaseInvoiceInput, tenantId: string) {
    if (!data.cashRegisterId || !this.prisma.cashRegister) return null;
    const register = await this.prisma.cashRegister.findFirst({
      where: { id: data.cashRegisterId, tenantId },
      select: { branchId: true },
    });
    if (!register) throw new NotFoundException('Cash register not found');
    return register.branchId;
  }

  private assertPolicyAllowsPayment(
    policy: ResolvedSupplierPaymentPolicy,
    invoice: PurchaseInvoice,
    currency: string,
    data: PayPurchaseInvoiceInput,
  ) {
    const invoiceCurrency = normalizeCurrency(invoice.currency);
    if (policy.settlementCurrency && currency !== policy.settlementCurrency) {
      throw new BadRequestException(
        'This supplier does not accept payment in the selected currency',
      );
    }
    if (policy.settlementMode === 'SAME_AS_INVOICE' && currency !== invoiceCurrency) {
      throw new BadRequestException('This supplier only accepts payment in the invoice currency');
    }
    if (
      policy.settlementMode === 'BASE_CURRENCY' &&
      currency !== normalizeCurrency(invoice.baseCurrency)
    ) {
      throw new BadRequestException(
        'This supplier only accepts payment in the invoice base currency',
      );
    }
    if (policy.rateBasis === 'INVOICE_RATE' && data.exchangeRate != null) {
      throw new BadRequestException(
        'A custom exchange rate is not allowed for this supplier payment policy',
      );
    }
    if (policy.requiresRateReason && data.exchangeRate != null && !data.rateReason?.trim()) {
      throw new BadRequestException('rateReason is required for this supplier payment policy');
    }
  }

  private async resolvePurchasePaymentRate(
    invoice: PurchaseInvoice,
    data: PayPurchaseInvoiceInput,
    policy: ResolvedSupplierPaymentPolicy,
    branchId?: string | null,
  ): Promise<ResolvedPurchasePaymentRate> {
    const currency = normalizeCurrency(data.currency);
    const invoiceCurrency = normalizeCurrency(invoice.currency);
    const invoiceBaseCurrency = normalizeCurrency(invoice.baseCurrency);
    const invoiceRate = Number(invoice.exchangeRate);
    if (!Number.isFinite(invoiceRate) || invoiceRate <= 0) {
      throw new BadRequestException('Purchase invoice has an invalid exchange rate');
    }
    const amount = this.round(data.amount);
    const manual = data.exchangeRate != null;

    if (!this.rates) {
      if (currency !== invoiceCurrency) {
        throw new BadRequestException('Payment currency must match the purchase invoice currency');
      }
      const baseAmount = this.round(amount * invoiceRate);
      return {
        exchangeRate: invoiceRate,
        exchangeRateForDestination: invoiceRate,
        baseAmount,
        baseCurrency: invoiceBaseCurrency,
        appliedDocumentAmount: amount,
        currencyRateId: null,
        rateReason: null,
        igtfAmount: 0,
        igtfBaseAmount: 0,
      };
    }

    if (policy.rateBasis === 'INVOICE_RATE' && currency === invoiceCurrency && !manual) {
      let igtfRate = 0;
      try {
        const probe: ResolvedPaymentRate = await this.rates.resolve({
          tenantId: invoice.tenantId,
          amount,
          currency,
          documentCurrency: invoiceCurrency,
          branchId,
          applyTransactionTax: policy.appliesIgtf,
        });
        igtfRate = probe.igtfRate;
      } catch (error) {
        if (!(error instanceof NotFoundException) && !(error instanceof BadRequestException))
          throw error;
      }
      const igtfAmount =
        policy.appliesIgtf && currency !== invoiceBaseCurrency ? this.round(amount * igtfRate) : 0;
      const baseAmount = this.round(amount * invoiceRate);
      return {
        exchangeRate: invoiceRate,
        exchangeRateForDestination: invoiceRate,
        baseAmount,
        baseCurrency: invoiceBaseCurrency,
        appliedDocumentAmount: amount,
        currencyRateId: null,
        rateReason: null,
        igtfAmount,
        igtfBaseAmount: this.round(igtfAmount * invoiceRate),
      };
    }

    const resolved: ResolvedPaymentRate = await this.rates.resolve({
      tenantId: invoice.tenantId,
      amount,
      currency,
      documentCurrency: invoiceCurrency,
      branchId,
      exchangeRate: data.exchangeRate,
      currencyRateId: data.currencyRateId,
      rateReason: data.rateReason,
      applyTransactionTax: policy.appliesIgtf,
    });
    const invoiceBaseAmount = await this.convertAmount(
      invoice.tenantId,
      resolved.baseAmount,
      resolved.baseCurrency,
      invoiceBaseCurrency,
    );
    return {
      exchangeRate: resolved.exchangeRate,
      exchangeRateForDestination: resolved.exchangeRate,
      baseAmount: resolved.baseAmount,
      baseCurrency: resolved.baseCurrency,
      appliedDocumentAmount: this.round(invoiceBaseAmount / invoiceRate),
      currencyRateId: manual ? null : resolved.currencyRateId,
      rateReason: resolved.rateReason ?? null,
      igtfAmount: policy.appliesIgtf ? resolved.igtfAmount : 0,
      igtfBaseAmount: policy.appliesIgtf ? resolved.igtfBaseAmount : 0,
    };
  }

  private async convertAmount(
    tenantId: string,
    amount: number,
    fromCurrency: string,
    toCurrency: string,
  ) {
    if (fromCurrency === toCurrency || !this.rates) return this.round(amount);
    const converted = await this.rates.convert({ tenantId, amount, fromCurrency, toCurrency });
    return this.round(converted.amount);
  }

  private async resolveDestinationCurrencyAndAmount(
    tenantId: string,
    data: PayPurchaseInvoiceInput,
    rate: ResolvedPurchasePaymentRate,
  ) {
    let destinationCurrency = rate.baseCurrency;
    if (data.bankAccountId && this.prisma.bankAccount) {
      const account = await this.prisma.bankAccount.findFirst({
        where: { id: data.bankAccountId, tenantId },
        select: { currency: true },
      });
      if (account) destinationCurrency = normalizeCurrency(account.currency);
    } else if (!data.bankAccountId && this.prisma.tenant) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { baseCurrency: true },
      });
      if (tenant) destinationCurrency = normalizeCurrency(tenant.baseCurrency);
    }
    const amount = await this.convertAmount(
      tenantId,
      rate.baseAmount,
      rate.baseCurrency,
      destinationCurrency,
    );
    rate.exchangeRateForDestination =
      amount > 0 ? this.round(amount / this.round(data.amount), 6) : rate.exchangeRate;
    return { currency: destinationCurrency, amount };
  }

  async applyCredit(id: string, data: CreditPurchaseInvoiceInput, actor: InvoiceActorContext) {
    const invoice = await this.getInvoice(id, actor.tenantId);
    if (!['matched', 'partially_paid'].includes(invoice.status)) {
      throw new BadRequestException('Only open purchase invoices can receive supplier credits');
    }
    if (!Number.isFinite(data.amount) || data.amount <= 0)
      throw new BadRequestException('Credit amount must be positive');
    if (data.amount > invoice.balance)
      throw new BadRequestException('Credit exceeds the purchase invoice balance');

    return this.prisma.$transaction(
      async (tx) => {
        const creditedAmount = this.round(invoice.creditedAmount + data.amount);
        const settled = creditedAmount >= this.round(invoice.total - invoice.paidAmount);
        const status: PurchaseInvoiceStatus = settled ? 'paid' : 'partially_paid';
        this.assertTransition(invoice.status, status);
        const updated = await this.repo.transitionInvoiceStatus(
          id,
          actor.tenantId,
          invoice.status,
          status,
          {
            creditedAmount,
            paidAt: settled ? new Date() : null,
            updatedById: actor.userId,
          },
          tx,
        );
        if (!updated)
          throw new ConflictException('Purchase invoice status changed; reload and retry');
        await this.appendEvent(
          'purchase.invoice.credited',
          updated,
          actor,
          {
            amount: data.amount,
            reason: data.reason,
            creditedAmount,
            balance: updated.balance,
          },
          tx,
        );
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
      },
      { isolationLevel: 'Serializable' },
    );
  }

  async close(id: string, actor: InvoiceActorContext) {
    const invoice = await this.getInvoice(id, actor.tenantId);
    this.assertTransition(invoice.status, 'closed');

    return this.prisma.$transaction(
      async (tx) => {
        const updated = await this.repo.transitionInvoiceStatus(
          id,
          actor.tenantId,
          'paid',
          'closed',
          {
            closedAt: new Date(),
            updatedById: actor.userId,
          },
          tx,
        );
        if (!updated)
          throw new ConflictException('Purchase invoice status changed; reload and retry');
        const hasOpen = await this.repo.hasOpenInvoicesForOrder(
          actor.tenantId,
          invoice.purchaseOrderId,
          tx,
        );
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
      },
      { isolationLevel: 'Serializable' },
    );
  }

  async cancel(id: string, reason: string, actor: InvoiceActorContext) {
    const invoice = await this.getInvoice(id, actor.tenantId);
    this.assertTransition(invoice.status, 'cancelled');
    return this.prisma.$transaction(
      async (tx) => {
        const updated = await this.repo.transitionInvoiceStatus(
          id,
          actor.tenantId,
          invoice.status,
          'cancelled',
          {
            updatedById: actor.userId,
          },
          tx,
        );
        if (!updated)
          throw new ConflictException('Purchase invoice status changed; reload and retry');
        await this.appendEvent('purchase.invoice.cancelled', updated, actor, { reason }, tx);
        return updated;
      },
      { isolationLevel: 'Serializable' },
    );
  }
}
