import { Injectable, Inject, BadRequestException, ConflictException, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { normalizeCurrency } from '@/common/utils/currency';
import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import {
  PaymentDestinationService,
  type PaymentDestination,
} from '@/modules/cash-payments/application/payment-destination.service';
import { PaymentRateService } from '@/modules/cash-payments/application/payment-rate.service';
import { CashBalanceService } from '@/modules/cash-payments/application/cash-balance.service';
import { PaymentLineService } from '@/modules/cash-payments/application/payment-line.service';
import { normalizePaymentMethodType } from '@/modules/cash-payments/domain/payment-method.entity';
import {
  CurrencyConfigService,
  type PricingCurrency,
} from '@/modules/localization/application/currency-config.service';
import { TaxPolicyService } from '@/modules/localization/application/tax-policy.service';
import { assertPriceMargin } from '@/modules/inventory/domain/price-margin';
import { resolveSaleMovementReason } from '@/modules/inventory/domain/stock-movement-reason';
import {
  calculateDocumentTotals,
  calculateLineTotals,
} from '@/modules/document-engine/domain/document.entity';
import { SalesPriceListService } from '@/modules/sales/application/sales-price-list.service';
import { PosRepository } from '../domain/pos.repository.interface';

interface PaymentAllocation {
  method: string;
  amount: number;
  currency: string;
  exchangeRate?: number;
  currencyRateId?: string | null;
  paymentMethodId?: string;
  destinationType?: string;
  destinationId?: string;
  rateReason?: string;
  bankName?: string;
  reference?: string;
  details?: string;
}

interface ResolvedAllocation extends PaymentAllocation {
  exchangeRate: number;
  baseAmount: number;
  appliedDocumentAmount: number;
  documentToBaseRate: number;
  currencyRateId: string | null;
  igtfRate: number;
  igtfAmount: number;
  igtfBaseAmount: number;
  igtfDocumentAmount: number;
  baseCurrency: string;
  destination: PaymentDestination;
  commissionRate: number;
  surchargeAmount: number;
  surchargeBaseAmount: number;
  surchargeAppliedAmount: number;
  receivedAmount: number;
  receivedBaseAmount: number;
}

interface PricedItem {
  productId: string;
  warehouseId?: string;
  quantity: number;
  unitPrice: number;
  behavior: string;
  isSellable: boolean;
  blockOnNoStock: boolean;
  name: string;
  sku: string | null;
  baseUnit: string;
  taxRate: number;
  liability: 'GRAVADO' | 'EXENTO' | 'NO_SUJETO';
  exemptBase: number;
  nonTaxableBase: number;
  taxAmount: number;
  discountAmount: number;
  lineTotal: number;
  subtotal: number;
}

const PAYMENT_EPSILON = 0.01;
const WALK_IN_DOCUMENT_ID = 'CONSUMIDOR-FINAL';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export const calculateLineSurcharge = (amount: number, commissionRate: number | null | undefined) => {
  const rate = Math.max(0, Number(commissionRate ?? 0));
  const surchargeAmount = round2(amount * rate);
  const receivedAmount = round2(amount + surchargeAmount);
  return {
    rate,
    surchargeAmount,
    receivedAmount,
    factor: amount > 0 ? receivedAmount / amount : 1,
  };
};

@Injectable()
export class QuickSaleService {
  constructor(
    @Inject('PosRepository') private readonly posRepo: PosRepository,
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly destinations: PaymentDestinationService,
    private readonly rates: PaymentRateService,
    private readonly cashBalances: CashBalanceService,
    private readonly paymentLines: PaymentLineService,
    private readonly currencyConfig: CurrencyConfigService,
    @Optional() private readonly idempotency?: OperationIdempotencyService,
    @Optional() private readonly taxPolicy?: TaxPolicyService,
    @Optional() private readonly priceLists?: SalesPriceListService,
  ) {}

  async execute(data: {
    tenantId: string; clientId?: string | null; cashRegisterId: string;
    subtotal: number; taxAmount: number; total: number; currency: string;
    changeCurrency?: string; notes?: string; paymentMethod: string;
    paymentAllocations?: PaymentAllocation[];
    items: Array<{ productId: string; warehouseId?: string; quantity: number; unitPrice: number }>;
    userId: string;
    operationId?: string;
    priceListId?: string;
  }) {
    if (!data.tenantId) throw new BadRequestException('Tenant context is required');
    const { operationId, ...payload } = data;
    const claim = operationId && this.idempotency
      ? {
          tenantId: data.tenantId,
          operationType: 'pos.quick_sale',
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
        throw new ConflictException('operationId was already used for a different result');
      }
    }
    if (!data.items.length || data.items.some(item => !Number.isFinite(item.quantity) || item.quantity <= 0)) throw new BadRequestException('Item quantity must be positive and finite');
    const session = await this.posRepo.findOpenSession(data.tenantId, data.cashRegisterId);
    if (!session) throw new BadRequestException('No open session for this register. Open a session first.');

    const register = await this.prisma.cashRegister.findUnique({
      where: { id: data.cashRegisterId },
      select: { branchId: true, branch: { select: { taxRegimeId: true } } },
    });
    const pricing = await this.currencyConfig.resolveReferenceCurrency(
      data.tenantId,
      register?.branchId ?? undefined,
    );
    const documentCurrency = normalizeCurrency(pricing.baseCurrency);
    const pricedItems = await this.priceItems(
      data.tenantId,
      data.items,
      pricing,
      register?.branch?.taxRegimeId ?? undefined,
      register?.branchId ?? undefined,
      data.priceListId,
    );
    const catalogTotals = calculateDocumentTotals(pricedItems);
    const { allocations, paid, change, surchargeTotal, transactionTaxTotal } = await this.resolveAllocations({
      ...data,
      currency: documentCurrency,
      total: catalogTotals.grandTotal,
      branchId: register?.branchId ?? undefined,
    });
    const grandTotal = round2(catalogTotals.grandTotal + surchargeTotal + transactionTaxTotal);
    const clientId =
      data.clientId && UUID_PATTERN.test(data.clientId)
        ? data.clientId
        : await this.ensureWalkInClient(data.tenantId);
    const documentId = crypto.randomUUID();
    const documentToBaseRate = allocations[0]?.documentToBaseRate ?? 1;
    const changeCurrency = normalizeCurrency(data.changeCurrency ?? documentCurrency);
    const changeBaseAmount = round2(change * documentToBaseRate);

    let changeAmount = change;
    let changeExchangeRate = documentToBaseRate;
    if (change > 0 && changeCurrency !== documentCurrency) {
      const converted = await this.rates.convert({
        tenantId: data.tenantId,
        amount: change,
        fromCurrency: documentCurrency,
        toCurrency: changeCurrency,
      });
      changeAmount = converted.amount;
      changeExchangeRate = converted.exchangeRate;
    }

    const cashAmount = allocations
      .filter((allocation) => allocation.destination.type === 'CASH_DRAWER')
      .reduce((sum, allocation) => sum + allocation.receivedBaseAmount, 0);

    const { order, invoice } = await this.prisma.$transaction(async (tx) => {
      const documentNumber = await this.nextDocumentNumber(tx, data.tenantId);
      await tx.document.create({
        data: {
          id: documentId,
          tenantId: data.tenantId,
          documentType: 'sales_invoice',
          status: 'posted',
          documentNumber,
          currency: documentCurrency,
          exchangeRate: documentToBaseRate,
          subtotal: catalogTotals.subtotal,
          exemptTotal: catalogTotals.exemptTotal,
          nonTaxableTotal: catalogTotals.nonTaxableTotal,
          taxTotal: catalogTotals.taxTotal,
          discountTotal: catalogTotals.discountTotal,
          surchargeTotal,
          transactionTaxTotal,
          roundingAdjustment: 0,
          grandTotal,
          notes: data.notes ?? null,
          createdById: data.userId,
          approvedById: data.userId,
          approvedAt: new Date(),
          lines: {
            create: pricedItems.map((item, index) => ({
              lineNumber: index + 1,
              description: item.name,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              taxRate: item.taxRate,
              liability: item.liability,
              exemptBase: item.exemptBase,
              nonTaxableBase: item.nonTaxableBase,
              taxAmount: item.taxAmount,
              discountAmount: item.discountAmount,
              lineTotal: item.lineTotal,
              productId: item.productId,
              warehouseId: item.warehouseId ?? null,
              unitOfMeasure: item.baseUnit,
            })),
          },
        },
      });

      const created = await tx.salesOrder.create({
        data: {
          tenantId: data.tenantId,
          documentId,
          clientId,
          status: 'approved',
          subtotal: catalogTotals.subtotal,
          taxAmount: catalogTotals.taxTotal,
          total: grandTotal,
          currency: documentCurrency,
          exchangeRate: round2(documentToBaseRate),
          notes: data.notes ?? null,
          type: 'pos',
        },
      });

      const invoice = await tx.salesInvoice.create({
        data: {
          tenantId: data.tenantId,
          documentId,
          salesOrderId: created.id,
          clientId,
          status: 'paid',
          subtotal: catalogTotals.subtotal,
          taxAmount: catalogTotals.taxTotal,
          total: grandTotal,
          currency: documentCurrency,
          currencyRate: documentToBaseRate,
          notes: data.notes ?? null,
          paidAt: new Date(),
          paymentMethodId: allocations.find((allocation) => allocation.paymentMethodId)?.paymentMethodId ?? null,
          salespersonId: data.userId,
          commissionRate: allocations[0]?.commissionRate ?? null,
        },
      });

      const netCash = round2(cashAmount - changeBaseAmount);
      if (netCash > 0) {
        await tx.cashRegister.update({
          where: { id: data.cashRegisterId },
          data: { balance: { increment: netCash } },
        });
      }

      const cashByCurrency: Record<string, number> = {};
      for (const allocation of allocations) {
        if (allocation.destination.type !== 'CASH_DRAWER') continue;
        const code = normalizeCurrency(allocation.currency);
        cashByCurrency[code] = round2((cashByCurrency[code] ?? 0) + allocation.receivedAmount);
      }
      if (change > 0) {
        cashByCurrency[changeCurrency] = round2((cashByCurrency[changeCurrency] ?? 0) - changeAmount);
      }
      for (const [currency, delta] of Object.entries(cashByCurrency)) {
        if (delta === 0) continue;
        await this.cashBalances.adjust({
          tenantId: data.tenantId,
          registerId: data.cashRegisterId,
          currency,
          delta,
          baseDelta: 0,
          client: tx,
        });
      }

      await this.paymentLines.record({
        tenantId: data.tenantId,
        documentType: 'sales_order',
        documentId: created.id,
        cashSessionId: session.id,
        cashRegisterId: data.cashRegisterId,
        tx,
        lines: [
          ...allocations.map((allocation) => ({
            method: allocation.method,
            destinationType: allocation.destination.type,
            destinationId:
              allocation.destination.type === 'CASH_DRAWER'
                ? null
                : allocation.destination.id,
            paymentMethodId: allocation.paymentMethodId,
            currency: normalizeCurrency(allocation.currency),
            amount: allocation.receivedAmount,
            exchangeRate: allocation.exchangeRate,
            baseAmount: allocation.receivedBaseAmount,
            appliedDocumentAmount: allocation.appliedDocumentAmount,
            igtfAmount: allocation.igtfAmount || null,
            igtfBaseAmount: allocation.igtfBaseAmount || null,
            surchargeAmount: allocation.surchargeAmount || null,
            surchargeBaseAmount: allocation.surchargeBaseAmount || null,
            paymentReference: allocation.reference ?? allocation.bankName,
          })),
          ...(change > 0
            ? [
                {
                  method: 'cash',
                  destinationType: 'CASH_DRAWER',
                  destinationId: null,
                  currency: changeCurrency,
                  amount: round2(changeAmount),
                  exchangeRate: changeExchangeRate,
                  baseAmount: changeBaseAmount,
                  appliedDocumentAmount: round2(changeAmount),
                  paymentReference: `POS change ${documentId}`,
                  lineType: 'CHANGE',
                },
              ]
            : []),
        ],
      });

      await tx.cashMovement.createMany({
        data: allocations.map((allocation) => ({
          registerId: data.cashRegisterId,
          type: 'in',
          amount: allocation.receivedAmount,
          currency: normalizeCurrency(allocation.currency),
          exchangeRate: allocation.exchangeRate,
          baseAmount: allocation.receivedBaseAmount,
          surchargeAmount: allocation.surchargeAmount || null,
          surchargeBaseAmount: allocation.surchargeBaseAmount || null,
          currencyRateId: allocation.currencyRateId,
          rateReason: allocation.rateReason ?? null,
          appliedDocumentAmount: allocation.appliedDocumentAmount,
          igtfAmount: allocation.igtfAmount || null,
          igtfBaseAmount: allocation.igtfBaseAmount || null,
          paymentMethod: allocation.method,
          destinationType: allocation.destination.type,
          destinationId: allocation.destination.id,
          paymentReference: allocation.reference ?? allocation.bankName ?? null,
          sessionId: session.id,
          referenceType: 'sales_order',
          referenceId: created.id,
          description: `POS sale ${documentId}${allocation.surchargeAmount > 0 ? ` · recargo ${allocation.surchargeAmount.toFixed(2)}` : ''}${allocation.details ? ` · ${allocation.details}` : ''}`,
          userId: data.userId,
        })),
      });

      if (change > 0) {
        await tx.cashMovement.create({
          data: {
            registerId: data.cashRegisterId,
            type: 'out',
            amount: round2(changeAmount),
            currency: changeCurrency,
            exchangeRate: changeExchangeRate,
            baseAmount: changeBaseAmount,
            appliedDocumentAmount: round2(changeAmount),
            paymentMethod: 'cash',
            destinationType: 'CASH_DRAWER',
            destinationId: data.cashRegisterId,
            sessionId: session.id,
            referenceType: 'sales_order',
            referenceId: created.id,
            description: `POS change ${documentId}`,
            userId: data.userId,
          },
        });
      }

      for (const allocation of allocations) {
        if (allocation.destination.type === 'BANK_ACCOUNT') {
          await tx.bankMovement.create({
            data: {
              tenantId: data.tenantId,
              bankAccountId: allocation.destination.id,
              type: 'in',
              amount: allocation.receivedAmount,
              currency: normalizeCurrency(allocation.currency),
              exchangeRate: allocation.exchangeRate,
              accountAmount: allocation.receivedBaseAmount,
              paymentMethod: allocation.method,
              referenceType: 'sales_order',
              referenceId: created.id,
              description: `POS sale ${documentId}`,
              userId: data.userId,
            },
          });
          await tx.bankAccount.update({
            where: { id: allocation.destination.id },
            data: { balance: { increment: allocation.baseAmount } },
          });
        }
        if (allocation.destination.type === 'WALLET') {
          await tx.walletMovement.create({
            data: {
              tenantId: data.tenantId,
              walletId: allocation.destination.id,
              type: 'in',
              amount: allocation.receivedAmount,
              currency: normalizeCurrency(allocation.currency),
              exchangeRate: allocation.exchangeRate,
              accountAmount: allocation.receivedBaseAmount,
              paymentMethod: allocation.method,
              referenceType: 'sales_order',
              referenceId: created.id,
              description: `POS sale ${documentId}`,
              userId: data.userId,
            },
          });
          await tx.wallet.update({
            where: { id: allocation.destination.id },
            data: { balance: { increment: allocation.baseAmount } },
          });
        }
      }

      for (const item of pricedItems) {
        const behavior = item.behavior;
        if (behavior === 'INPUT' && item.isSellable === false) {
          throw new BadRequestException(`Input products configured only for consumption cannot be sold: ${item.productId}`);
        }
        if (behavior === 'SERVICE') continue;
        if (!item.warehouseId) {
          throw new BadRequestException(`Warehouse is required for product ${item.productId}`);
        }
        const warehouseId = item.warehouseId;

        const stockClient = (tx as any).stock;
        const conditionalDecrement = typeof stockClient?.updateMany === 'function';
        const current = await stockClient.findUnique({
          where: { productId_warehouseId: { productId: item.productId, warehouseId } },
          select: { quantity: true, committedQuantity: true },
        });
        const physical = Number(current?.quantity ?? 0);
        const committed = Number(current?.committedQuantity ?? 0);
        const available = Math.max(0, physical - committed);
        const strict = behavior === 'RESALE' && item.blockOnNoStock;

        if (strict && available < item.quantity) {
          throw new BadRequestException(`Stock insuficiente para el producto ${item.productId}`);
        }
        const decrementQty = strict ? item.quantity : Math.min(item.quantity, available);
        if (decrementQty > 0) {
          if (conditionalDecrement) {
            const updated = await stockClient.updateMany({
              where: {
                productId: item.productId, warehouseId,
                quantity: physical, committedQuantity: committed,
                product: { tenantId: data.tenantId, isActive: true, deletedAt: null, isService: false },
                warehouse: { tenantId: data.tenantId, isActive: true, OR: [{ branchId: null }, { branch: { tenantId: data.tenantId, isActive: true } }] },
              },
              data: { quantity: { decrement: decrementQty } },
            });
            if (updated.count !== 1) throw new BadRequestException(`Stock insuficiente para el producto ${item.productId}`);
          } else {
            await stockClient.update({
              where: { productId_warehouseId: { productId: item.productId, warehouseId } },
              data: { quantity: { decrement: decrementQty } },
            });
          }

          const stockAfter = typeof stockClient?.findUniqueOrThrow === 'function'
            ? await stockClient.findUniqueOrThrow({ where: { productId_warehouseId: { productId: item.productId, warehouseId } } })
            : await stockClient.findUnique({ where: { productId_warehouseId: { productId: item.productId, warehouseId: item.warehouseId } } });

          const stockLotClient = (tx as any).stockLot;
          if (stockLotClient && typeof stockLotClient.findMany === 'function') {
            const lots = await stockLotClient.findMany({ where: { tenantId: data.tenantId, productId: item.productId, warehouseId, quantity: { gt: 0 } }, select: { quantity: true } });
            if (lots.reduce((sum: number, lot: { quantity: number }) => sum + lot.quantity, 0) > stockAfter.quantity) {
              throw new BadRequestException('Select a lot through inventory: unallocated stock is insufficient');
            }
          }

          await tx.stockMovement.create({
            data: {
              productId: item.productId,
              warehouseId,
              type: 'out',
              quantity: decrementQty,
              reason: resolveSaleMovementReason(behavior as any) ?? 'ADJUSTMENT_OUT',
              referenceType: 'sales_order',
              referenceId: created.id,
              userId: data.userId,
              balanceBefore: stockAfter.quantity + decrementQty,
              balanceAfter: stockAfter.quantity,
            },
          });
        }
      }

      return { order: created, invoice };
    });

    this.eventEmitter.emit('document.created', {
      eventType: 'document.created',
      tenantId: data.tenantId,
      documentId,
      documentType: 'sales_invoice',
      timestamp: new Date().toISOString(),
      triggeredBy: data.userId,
      metadata: {
        clientId,
        invoiceId: invoice.id,
        subtotal: catalogTotals.subtotal,
        taxAmount: catalogTotals.taxTotal,
        surchargeTotal,
        transactionTaxTotal,
        total: grandTotal,
        currency: documentCurrency,
        changeCurrency,
        change,
        changeAmount,
        paymentMethod: data.paymentMethod,
        paymentAllocations: allocations,
        lines: pricedItems,
        source: 'pos',
        sessionId: session.id,
      },
    });

    const result = {
      documentId,
      invoiceId: invoice.id,
      sessionId: session.id,
      status: 'approved',
      orderId: order.id,
      total: grandTotal,
      surchargeTotal,
      transactionTaxTotal,
      grandTotal,
      paid,
      change,
      changeCurrency,
      changeAmount: round2(changeAmount),
    };
    if (claim) await this.idempotency!.complete(claim, JSON.stringify(result));
    return result;
  }

  private async priceItems(
    tenantId: string,
    items: Array<{
      productId: string;
      warehouseId?: string;
      quantity: number;
      unitPrice: number;
      priceOverrideReason?: string;
      approvedByUserId?: string;
    }>,
    pricing: PricingCurrency,
    taxRegimeId?: string | null,
    branchId?: string | null,
    priceListId?: string,
  ): Promise<PricedItem[]> {
    const catalogRate = pricing.currency === pricing.baseCurrency
      ? 1
      : (await this.rates.convert({
        tenantId,
        amount: 1,
        fromCurrency: pricing.currency,
        toCurrency: pricing.baseCurrency,
      })).rate;
    const productIds = [...new Set(items.map((item) => item.productId))];
    const productRows = await this.prisma.product.findMany({
      where: { tenantId, id: { in: productIds }, deletedAt: null },
      select: {
        id: true,
        name: true,
        sku: true,
        unitPrice: true,
        pricingMode: true,
        rate: true,
        costPrice: true,
        minMarginPercent: true,
        baseUnit: true,
        inventoryBehavior: true,
        isService: true,
        isSellable: true,
        blockOnNoStock: true,
        taxId: true,
        categoryId: true,
        category: { select: { defaultTaxId: true, minMarginPercent: true } },
        tax: { select: { rate: true, isActive: true, type: true } },
      },
    });
    const productById = new Map(productRows.map((row) => [row.id, row]));

    return Promise.all(items.map(async (item) => {
      const product = productById.get(item.productId);
      if (!product) throw new BadRequestException(`Producto no encontrado: ${item.productId}`);

      const hasPriceOverride = Boolean(item.priceOverrideReason || item.approvedByUserId);
      const resolvedPrice = !hasPriceOverride && this.priceLists
        ? await this.priceLists.resolvePrice({
          tenantId,
          productId: item.productId,
          quantity: item.quantity,
          priceListId,
          branchId: branchId ?? undefined,
          currency: pricing.currency,
        })
        : null;
      const catalogUnitPrice = hasPriceOverride
        ? Number(item.unitPrice)
        : product.pricingMode === 'POR_HORA'
          ? Number(product.rate ?? 0)
          : resolvedPrice?.unitPrice ?? Number(product.unitPrice);
      assertPriceMargin({
        unitPrice: catalogUnitPrice,
        costPrice: Number(product.costPrice ?? 0),
        minMarginPercent: product.minMarginPercent ?? product.category?.minMarginPercent,
        overrideReason: item.priceOverrideReason,
        approvedByUserId: item.approvedByUserId,
      });
      const unitPrice = round2(catalogUnitPrice * catalogRate);
      const resolvedTax = this.taxPolicy
        ? await this.taxPolicy.resolve({
          tenantId,
          productTaxId: product.taxId,
          categoryTaxId: product.category?.defaultTaxId,
          taxRegimeId,
        })
        : null;
      const taxRate = resolvedTax
        ? resolvedTax.taxRate
        : product.tax?.isActive === false ? 0 : round2(Number(product.tax?.rate ?? 0));
      const liability = resolvedTax?.liability ?? 'GRAVADO';
      const totals = calculateLineTotals({ quantity: item.quantity, unitPrice, taxRate, liability, currency: pricing.currency });
      return {
        productId: item.productId,
        warehouseId: item.warehouseId,
        quantity: item.quantity,
        unitPrice,
        behavior: product.inventoryBehavior ?? (product.isService ? 'SERVICE' : 'RESALE'),
        isSellable: product.isSellable ?? true,
        blockOnNoStock: product.blockOnNoStock ?? true,
        name: product.name,
        sku: product.sku ?? null,
        baseUnit: product.baseUnit,
        taxRate,
        liability,
        exemptBase: totals.exemptBase,
        nonTaxableBase: totals.nonTaxableBase,
        taxAmount: totals.taxAmount,
        discountAmount: totals.discountAmount,
        lineTotal: totals.lineTotal,
        subtotal: totals.subtotal,
      };
    }));
  }

  private async nextDocumentNumber(tx: any, tenantId: string): Promise<string> {
    const date = new Date();
    const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
    const reserved = await tx.documentSequence.upsert({
      where: { tenantId_scopeKey: { tenantId, scopeKey: 'INV' } },
      update: { nextValue: { increment: 1 } },
      create: { tenantId, scopeKey: 'INV', nextValue: 2 },
      select: { nextValue: true },
    });
    const sequence = Math.max(1, Number(reserved.nextValue) - 1);
    return `INV-${stamp}-${String(sequence).padStart(6, '0')}`;
  }

  private async resolveAllocations(data: {
    tenantId: string;
    cashRegisterId: string;
    branchId?: string | null;
    total: number;
    currency: string;
    paymentMethod: string;
    paymentAllocations?: PaymentAllocation[];
  }): Promise<{ allocations: ResolvedAllocation[]; paid: number; change: number; surchargeTotal: number; transactionTaxTotal: number }> {
    const documentCurrency = normalizeCurrency(data.currency);
    const requested: PaymentAllocation[] = data.paymentAllocations?.length
      ? data.paymentAllocations
      : [{ method: data.paymentMethod, amount: data.total, currency: documentCurrency }];

    const allocations: ResolvedAllocation[] = [];
    let paid = 0;
    let nonCash = 0;

    for (const allocation of requested) {
      if (!normalizePaymentMethodType(allocation.method)) {
        throw new BadRequestException(`Método de pago no válido: ${allocation.method}`);
      }
      if (!Number.isFinite(allocation.amount) || allocation.amount <= 0) {
        throw new BadRequestException('Cada pago debe tener un monto mayor a 0');
      }
      if (allocation.exchangeRate !== undefined && (!Number.isFinite(allocation.exchangeRate) || allocation.exchangeRate <= 0)) {
        throw new BadRequestException('Cada pago debe tener una tasa de cambio mayor a 0');
      }

      const destination = await this.destinations.resolve({
        tenantId: data.tenantId,
        method: allocation.method,
        cashRegisterId: data.cashRegisterId,
        currency: allocation.currency,
        paymentMethodId: allocation.paymentMethodId,
        destinationType: allocation.destinationType,
        destinationId: allocation.destinationId,
      });
      const rate = await this.rates.resolve({
        tenantId: data.tenantId,
        amount: allocation.amount,
        currency: allocation.currency,
        documentCurrency,
        branchId: data.branchId,
        exchangeRate: allocation.exchangeRate,
        currencyRateId: allocation.currencyRateId,
        rateReason: allocation.rateReason,
      });

      const { rate: commissionRate, surchargeAmount, receivedAmount, factor } =
        calculateLineSurcharge(allocation.amount, destination.commissionRate);
      const receivedBaseAmount = round2(rate.baseAmount * factor);
      const surchargeBaseAmount = round2(receivedBaseAmount - rate.baseAmount);
      const surchargeAppliedAmount = round2(
        rate.documentToBaseRate > 0 ? surchargeBaseAmount / rate.documentToBaseRate : surchargeAmount,
      );

      const resolved: ResolvedAllocation = {
        ...allocation,
        ...rate,
        igtfDocumentAmount: rate.igtfDocumentAmount ?? 0,
        destination,
        commissionRate,
        surchargeAmount,
        surchargeBaseAmount,
        surchargeAppliedAmount,
        receivedAmount,
        receivedBaseAmount,
      };
      allocations.push(resolved);
      paid += resolved.appliedDocumentAmount + surchargeAppliedAmount + resolved.igtfDocumentAmount;
      if (allocation.method !== 'cash') {
        nonCash += resolved.appliedDocumentAmount + surchargeAppliedAmount + resolved.igtfDocumentAmount;
      }
    }

    const surchargeTotal = round2(allocations.reduce((sum, allocation) => sum + allocation.surchargeAppliedAmount, 0));
    const transactionTaxTotal = round2(allocations.reduce((sum, allocation) => sum + allocation.igtfDocumentAmount, 0));
    const grandTotal = round2(data.total + surchargeTotal + transactionTaxTotal);

    if (paid + PAYMENT_EPSILON < grandTotal) {
      throw new BadRequestException('El pago no cubre el total de la venta, incluidos recargo e impuesto a las transacciones');
    }
    if (nonCash > grandTotal + PAYMENT_EPSILON) {
      throw new BadRequestException(
        'Solo el efectivo puede exceder el total; el vuelto se entrega en efectivo',
      );
    }

    return {
      allocations,
      paid: round2(paid),
      change: round2(Math.max(0, paid - grandTotal)),
      surchargeTotal,
      transactionTaxTotal,
    };
  }

  private async ensureWalkInClient(tenantId: string): Promise<string> {
    const client = await this.prisma.client.upsert({
      where: { tenantId_documentId: { tenantId, documentId: WALK_IN_DOCUMENT_ID } },
      update: {},
      create: {
        tenantId,
        documentId: WALK_IN_DOCUMENT_ID,
        legalName: 'Consumidor Final',
        taxId: 'V-0',
      },
      select: { id: true },
    });
    return client.id;
  }
}
