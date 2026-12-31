import {
  Injectable,
  Inject,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CashBalanceService } from '@/modules/cash-payments/application/cash-balance.service';
import {
  PaymentDestinationService,
  type PaymentDestination,
} from '@/modules/cash-payments/application/payment-destination.service';
import { PaymentLineService } from '@/modules/cash-payments/application/payment-line.service';
import { PaymentRateService } from '@/modules/cash-payments/application/payment-rate.service';
import { normalizePaymentMethodType } from '@/modules/cash-payments/domain/payment-method.entity';
import {
  calculateDocumentTotals,
  calculateLineTotals,
} from '@/modules/document-engine/domain/document.entity';
import { assertPriceMargin } from '@/modules/inventory/domain/price-margin';
import { resolveSaleMovementReason } from '@/modules/inventory/domain/stock-movement-reason';
import {
  CurrencyConfigService,
  type PricingCurrency,
} from '@/modules/localization/application/currency-config.service';
import { TaxPolicyService } from '@/modules/localization/application/tax-policy.service';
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
  receivedAmount?: number;
  denominationBreakdown?: Record<string, number>;
}

type ChangeRoundingMode = 'FLOOR_TO_MIN_AVAILABLE_DENOMINATION' | 'COMBINE_AVAILABLE_DENOMINATIONS';

interface ChangeLineInput {
  currency: string;
  amount: number;
  denominationBreakdown?: Record<string, number>;
  acceptedByCustomer?: boolean;
}

interface ResolvedChangeLine extends ChangeLineInput {
  exchangeRate: number;
  baseAmount: number;
  documentAmount: number;
  deliveredAmount: number;
  deliveredBaseAmount: number;
  deliveredDocumentAmount: number;
  roundingStep: number | null;
  roundingAdjustment: number;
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
  receivedDocumentAmount: number;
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
  taxCode: string | null;
  taxLocalCode: string | null;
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
const round6 = (value: number) => Math.round((value + Number.EPSILON) * 1_000_000) / 1_000_000;

export const calculateLineSurcharge = (
  amount: number,
  commissionRate: number | null | undefined,
) => {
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
    tenantId: string;
    clientId?: string | null;
    cashRegisterId: string;
    subtotal: number;
    taxAmount: number;
    total: number;
    currency: string;
    changeCurrency?: string;
    changeLines?: ChangeLineInput[];
    notes?: string;
    paymentMethod: string;
    changeRoundingMode?: ChangeRoundingMode;
    changeAvailabilityConfirmed?: boolean;
    paymentAllocations?: PaymentAllocation[];
    items: Array<{ productId: string; warehouseId?: string; quantity: number; unitPrice: number }>;
    userId: string;
    operationId?: string;
    priceListId?: string;
  }) {
    if (!data.tenantId) throw new BadRequestException('Tenant context is required');
    const { operationId, ...payload } = data;
    const claim =
      operationId && this.idempotency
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

    let transactionCommitted = false;
    try {
      if (
        !data.items.length ||
        data.items.some((item) => !Number.isFinite(item.quantity) || item.quantity <= 0)
      )
        throw new BadRequestException('Item quantity must be positive and finite');
      const session = await this.posRepo.findOpenSession(data.tenantId, data.cashRegisterId);
      if (!session)
        throw new BadRequestException('No open session for this register. Open a session first.');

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
      const { allocations, paid, change, surchargeTotal, transactionTaxTotal } =
        await this.resolveAllocations({
          ...data,
          currency: documentCurrency,
          total: catalogTotals.grandTotal,
          branchId: register?.branchId ?? undefined,
        });
      const grandTotal = round2(catalogTotals.grandTotal + surchargeTotal + transactionTaxTotal);
      const clientId = await this.resolveClientId(data.tenantId, data.clientId);
      const documentId = crypto.randomUUID();
      const documentToBaseRate = allocations[0]?.documentToBaseRate ?? 1;
      const baseCurrency = allocations[0]?.baseCurrency ?? documentCurrency;
      const changeLines = await this.resolveChangeLines({
        tenantId: data.tenantId,
        sessionId: session.id,
        documentCurrency,
        baseCurrency,
        change,
        changeCurrency: data.changeCurrency,
        lines: data.changeLines,
        cashCurrencies: allocations
          .filter((allocation) => allocation.destination.type === 'CASH_DRAWER')
          .map((allocation) => normalizeCurrency(allocation.currency)),
        roundingMode: data.changeRoundingMode,
        availabilityConfirmed: data.changeAvailabilityConfirmed,
      });
      const payableChangeLines = changeLines.filter((line) => line.deliveredAmount > 0);
      const primaryChange = payableChangeLines[0];
      const changeCurrency = normalizeCurrency(
        primaryChange?.currency ?? data.changeCurrency ?? documentCurrency,
      );
      const changeAmount = round2(primaryChange?.deliveredAmount ?? 0);
      const _changeExchangeRate = primaryChange?.exchangeRate ?? documentToBaseRate;
      const changeBaseAmount = round2(
        payableChangeLines.reduce((sum, line) => sum + line.deliveredBaseAmount, 0),
      );
      const deliveredDocumentTotal = round2(
        changeLines.reduce((sum, line) => sum + line.deliveredDocumentAmount, 0),
      );
      const changeRoundingAdjustment =
        data.changeRoundingMode === 'COMBINE_AVAILABLE_DENOMINATIONS'
          ? round2(Math.max(0, change - deliveredDocumentTotal))
          : round2(
              changeLines.reduce(
                (sum, line) => sum + line.documentAmount - line.deliveredDocumentAmount,
                0,
              ),
            );
      await this.assertChangeDenominationsAvailable(data.tenantId, session.id, payableChangeLines);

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
                taxCode: item.taxCode,
                taxLocalCode: item.taxLocalCode,
                taxLiability: item.liability,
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
            paymentMethodId:
              allocations.find((allocation) => allocation.paymentMethodId)?.paymentMethodId ?? null,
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
        for (const line of payableChangeLines) {
          const currency = normalizeCurrency(line.currency);
          cashByCurrency[currency] = round2((cashByCurrency[currency] ?? 0) - line.deliveredAmount);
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
                allocation.destination.type === 'CASH_DRAWER' ? null : allocation.destination.id,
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
            ...payableChangeLines.map((line) => ({
              method: 'cash',
              destinationType: 'CASH_DRAWER',
              destinationId: null,
              currency: normalizeCurrency(line.currency),
              amount: line.deliveredAmount,
              exchangeRate: line.exchangeRate,
              baseAmount: line.deliveredBaseAmount,
              appliedDocumentAmount: line.deliveredDocumentAmount,
              paymentReference: `POS change ${documentId}`,
              lineType: 'CHANGE',
            })),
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
            ...(allocation.denominationBreakdown
              ? { denominationBreakdown: allocation.denominationBreakdown }
              : {}),
            paymentReference: allocation.reference ?? allocation.bankName ?? null,
            sessionId: session.id,
            referenceType: 'sales_order',
            referenceId: created.id,
            description: `POS sale ${documentId}${allocation.surchargeAmount > 0 ? ` · recargo ${allocation.surchargeAmount.toFixed(2)}` : ''}${allocation.details ? ` · ${allocation.details}` : ''}`,
            userId: data.userId,
          })),
        });

        for (const line of payableChangeLines) {
          const currency = normalizeCurrency(line.currency);
          await tx.cashMovement.create({
            data: {
              registerId: data.cashRegisterId,
              type: 'out',
              amount: line.deliveredAmount,
              currency,
              exchangeRate: line.exchangeRate,
              baseAmount: line.deliveredBaseAmount,
              appliedDocumentAmount: line.deliveredDocumentAmount,
              ...(line.denominationBreakdown
                ? { denominationBreakdown: line.denominationBreakdown }
                : {}),
              paymentMethod: 'cash',
              destinationType: 'CASH_DRAWER',
              destinationId: data.cashRegisterId,
              sessionId: session.id,
              referenceType: 'sales_order',
              referenceId: created.id,
              description: `POS change ${documentId}${line.roundingAdjustment > 0 ? ` · redondeo ${line.roundingAdjustment.toFixed(2)} ${currency} (paso ${line.roundingStep} ${currency}, exacto ${line.amount.toFixed(2)} ${currency})` : ''}`,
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
                accountAmount: allocation.receivedAmount,
                paymentMethod: allocation.method,
                referenceType: 'sales_order',
                referenceId: created.id,
                description: `POS sale ${documentId}`,
                userId: data.userId,
              },
            });
            await tx.bankAccount.update({
              where: { id: allocation.destination.id },
              data: { balance: { increment: allocation.receivedAmount } },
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
                accountAmount: allocation.receivedAmount,
                paymentMethod: allocation.method,
                referenceType: 'sales_order',
                referenceId: created.id,
                description: `POS sale ${documentId}`,
                userId: data.userId,
              },
            });
            await tx.wallet.update({
              where: { id: allocation.destination.id },
              data: { balance: { increment: allocation.receivedAmount } },
            });
          }
        }

        for (const item of pricedItems) {
          const behavior = item.behavior;
          if (behavior === 'INPUT' && item.isSellable === false) {
            throw new BadRequestException(
              `Input products configured only for consumption cannot be sold: ${item.productId}`,
            );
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
                  productId: item.productId,
                  warehouseId,
                  quantity: physical,
                  committedQuantity: committed,
                  product: {
                    tenantId: data.tenantId,
                    isActive: true,
                    deletedAt: null,
                    isService: false,
                  },
                  warehouse: {
                    tenantId: data.tenantId,
                    isActive: true,
                    OR: [
                      { branchId: null },
                      { branch: { tenantId: data.tenantId, isActive: true } },
                    ],
                  },
                },
                data: { quantity: { decrement: decrementQty } },
              });
              if (updated.count !== 1)
                throw new BadRequestException(
                  `Stock insuficiente para el producto ${item.productId}`,
                );
            } else {
              await stockClient.update({
                where: { productId_warehouseId: { productId: item.productId, warehouseId } },
                data: { quantity: { decrement: decrementQty } },
              });
            }

            const stockAfter =
              typeof stockClient?.findUniqueOrThrow === 'function'
                ? await stockClient.findUniqueOrThrow({
                    where: { productId_warehouseId: { productId: item.productId, warehouseId } },
                  })
                : await stockClient.findUnique({
                    where: {
                      productId_warehouseId: {
                        productId: item.productId,
                        warehouseId: item.warehouseId,
                      },
                    },
                  });

            const consumedLotId = await this.consumeLotsForSale(tx, {
              tenantId: data.tenantId,
              productId: item.productId,
              warehouseId,
              soldQuantity: decrementQty,
              balanceAfter: Number(stockAfter.quantity ?? 0),
            });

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
                lotId: consumedLotId,
                balanceBefore: stockAfter.quantity + decrementQty,
                balanceAfter: stockAfter.quantity,
              },
            });
          }
        }

        return { order: created, invoice };
      });
      transactionCommitted = true;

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
          changeRoundingAdjustment,
          changeLines: payableChangeLines,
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
        changeRoundingAdjustment,
        changeLines: payableChangeLines.map((line) => ({
          currency: normalizeCurrency(line.currency),
          amount: line.deliveredAmount,
          exactAmount: line.amount,
          roundingStep: line.roundingStep,
          roundingAdjustment: line.roundingAdjustment,
          denominationBreakdown: line.denominationBreakdown ?? null,
          acceptedByCustomer: line.acceptedByCustomer ?? false,
        })),
      };
      if (claim) await this.idempotency!.complete(claim, JSON.stringify(result));
      return result;
    } catch (error) {
      if (claim && !transactionCommitted) {
        try {
          await this.idempotency!.release(claim);
        } catch {
          // Preserve the original checkout error; the pending claim remains retryable diagnostic data.
        }
      }
      throw error;
    }
  }

  private async consumeLotsForSale(
    tx: any,
    input: {
      tenantId: string;
      productId: string;
      warehouseId: string;
      soldQuantity: number;
      balanceAfter: number;
    },
  ): Promise<string | null> {
    const lotClient = tx?.stockLot;
    if (
      !lotClient ||
      typeof lotClient.findMany !== 'function' ||
      typeof lotClient.updateMany !== 'function'
    ) {
      return null;
    }

    const lots = await lotClient.findMany({
      where: {
        tenantId: input.tenantId,
        productId: input.productId,
        warehouseId: input.warehouseId,
        quantity: { gt: 0 },
      },
      orderBy: [{ expirationDate: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, quantity: true },
    });

    const trackedQuantity = lots.reduce(
      (sum: number, lot: { quantity: number }) => sum + Math.max(0, Number(lot.quantity) || 0),
      0,
    );
    if (trackedQuantity <= 1e-9) return null;

    let requiredReduction = round2(Math.max(0, trackedQuantity - input.balanceAfter));
    let remainingSold = Math.max(0, Number(input.soldQuantity) || 0);
    if (requiredReduction <= 1e-9 || remainingSold <= 1e-9) return null;

    let firstLotId: string | null = null;
    for (const lot of lots) {
      if (requiredReduction <= 1e-9 || remainingSold <= 1e-9) break;
      const lotQuantity = Math.max(0, Number(lot.quantity) || 0);
      const quantity = Math.min(lotQuantity, requiredReduction, remainingSold);
      if (quantity <= 1e-9) continue;

      const updated = await lotClient.updateMany({
        where: { id: lot.id, quantity: { gte: quantity } },
        data: { quantity: { decrement: quantity } },
      });
      if (updated.count !== 1) {
        throw new BadRequestException(
          'Select a lot through inventory: unallocated stock is insufficient',
        );
      }

      if (!firstLotId) firstLotId = lot.id;
      requiredReduction = round2(requiredReduction - quantity);
      remainingSold = round2(remainingSold - quantity);
    }

    if (requiredReduction > 1e-9) {
      throw new BadRequestException(
        'Select a lot through inventory: unallocated stock is insufficient',
      );
    }
    return firstLotId;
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
    const catalogRate =
      pricing.currency === pricing.baseCurrency
        ? 1
        : (
            await this.rates.convert({
              tenantId,
              amount: 1,
              fromCurrency: pricing.currency,
              toCurrency: pricing.baseCurrency,
            })
          ).rate;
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

    return Promise.all(
      items.map(async (item) => {
        const product = productById.get(item.productId);
        if (!product) throw new BadRequestException(`Producto no encontrado: ${item.productId}`);

        const hasPriceOverride = Boolean(item.priceOverrideReason || item.approvedByUserId);
        const resolvedPrice =
          !hasPriceOverride && this.priceLists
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
            : (resolvedPrice?.unitPrice ?? Number(product.unitPrice));
        assertPriceMargin({
          unitPrice: catalogUnitPrice,
          costPrice: Number(product.costPrice ?? 0),
          minMarginPercent: Number(
            product.minMarginPercent ?? product.category?.minMarginPercent ?? 0,
          ),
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
        if (this.taxPolicy && !resolvedTax && (product.isSellable ?? true)) {
          throw new BadRequestException(`Producto sin impuesto IVA configurado: ${product.name}`);
        }
        const taxRate = resolvedTax
          ? resolvedTax.taxRate
          : product.tax?.isActive === false
            ? 0
            : round2(Number(product.tax?.rate ?? 0));
        const liability = resolvedTax?.liability ?? 'GRAVADO';
        const taxCode = resolvedTax?.code ?? null;
        const taxLocalCode = resolvedTax?.localCode ?? null;
        const totals = calculateLineTotals({
          quantity: item.quantity,
          unitPrice,
          taxRate,
          liability,
          currency: pricing.currency,
        });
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
          taxCode,
          taxLocalCode,
          liability,
          exemptBase: totals.exemptBase,
          nonTaxableBase: totals.nonTaxableBase,
          taxAmount: totals.taxAmount,
          discountAmount: totals.discountAmount,
          lineTotal: totals.lineTotal,
          subtotal: totals.subtotal,
        };
      }),
    );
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
  }): Promise<{
    allocations: ResolvedAllocation[];
    paid: number;
    change: number;
    surchargeTotal: number;
    transactionTaxTotal: number;
  }> {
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
      if (
        allocation.exchangeRate !== undefined &&
        (!Number.isFinite(allocation.exchangeRate) || allocation.exchangeRate <= 0)
      ) {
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
        paymentMethodId: allocation.paymentMethodId ?? null,
      });

      const { rate: commissionRate, surchargeAmount } = calculateLineSurcharge(
        allocation.amount,
        destination.commissionRate,
      );
      const transactionTaxAmount = round2(rate.igtfAmount ?? 0);
      const debtAmount = round2(allocation.amount + surchargeAmount + transactionTaxAmount);
      const declaredReceived =
        allocation.receivedAmount === undefined ? null : round2(allocation.receivedAmount);
      if (declaredReceived !== null) {
        if (!Number.isFinite(declaredReceived) || declaredReceived <= 0) {
          throw new BadRequestException('El monto recibido debe ser mayor a 0');
        }
        if (
          destination.type !== 'CASH_DRAWER' &&
          Math.abs(declaredReceived - debtAmount) > PAYMENT_EPSILON
        ) {
          throw new BadRequestException(
            'El monto recibido solo puede exceder la deuda en pagos en efectivo',
          );
        }
        if (declaredReceived + PAYMENT_EPSILON < debtAmount) {
          throw new BadRequestException('El monto recibido no puede ser menor a la deuda del pago');
        }
      }
      const receivedAmount = declaredReceived ?? debtAmount;
      if (destination.type === 'CASH_DRAWER') {
        await this.assertCashReceivedMatchesDenominations({
          tenantId: data.tenantId,
          currency: allocation.currency,
          amount: receivedAmount,
          breakdown: allocation.denominationBreakdown,
        });
      }
      const surchargeBaseAmount = round2(surchargeAmount * rate.exchangeRate);
      const expectedBaseAmount = round2(
        rate.baseAmount + surchargeBaseAmount + (rate.igtfBaseAmount ?? 0),
      );
      const allocationExchangeRate = Number(rate.exchangeRate) > 0 ? Number(rate.exchangeRate) : 1;
      const receivedBaseAmount =
        declaredReceived === null
          ? expectedBaseAmount
          : round2(receivedAmount * allocationExchangeRate);
      const documentToBaseRate =
        Number(rate.documentToBaseRate) > 0 ? Number(rate.documentToBaseRate) : 1;
      const surchargeAppliedAmount = round2(
        rate.documentToBaseRate > 0
          ? surchargeBaseAmount / rate.documentToBaseRate
          : surchargeAmount,
      );
      const debtDocumentAmount = round2(
        rate.appliedDocumentAmount + surchargeAppliedAmount + (rate.igtfDocumentAmount ?? 0),
      );
      const extraDocumentAmount =
        declaredReceived === null
          ? 0
          : round2(((receivedAmount - debtAmount) * allocationExchangeRate) / documentToBaseRate);
      const receivedDocumentAmount = round2(debtDocumentAmount + extraDocumentAmount);

      const resolved: ResolvedAllocation = {
        ...allocation,
        ...rate,
        igtfAmount: transactionTaxAmount,
        igtfDocumentAmount: rate.igtfDocumentAmount ?? 0,
        destination,
        commissionRate,
        surchargeAmount,
        surchargeBaseAmount,
        surchargeAppliedAmount,
        receivedAmount,
        receivedBaseAmount,
        receivedDocumentAmount,
      };
      allocations.push(resolved);
      paid += resolved.receivedDocumentAmount;
      if (allocation.method !== 'cash') {
        nonCash +=
          resolved.appliedDocumentAmount + surchargeAppliedAmount + resolved.igtfDocumentAmount;
      }
    }

    const surchargeTotal = round2(
      allocations.reduce((sum, allocation) => sum + allocation.surchargeAppliedAmount, 0),
    );
    const transactionTaxTotal = round2(
      allocations.reduce((sum, allocation) => sum + allocation.igtfDocumentAmount, 0),
    );
    const grandTotal = round2(data.total + surchargeTotal + transactionTaxTotal);
    const nonCashRoundingTolerance = allocations.reduce((sum, allocation) => {
      if (String(allocation.method).toLowerCase() === 'cash') return sum;
      const exchangeRate =
        Number(allocation.exchangeRate) > 0 ? Number(allocation.exchangeRate) : 1;
      const rateToDocument =
        Number(allocation.documentToBaseRate) > 0 ? 1 / Number(allocation.documentToBaseRate) : 1;
      return sum + exchangeRate * PAYMENT_EPSILON * rateToDocument;
    }, 0);
    const overpayTolerance = Math.max(PAYMENT_EPSILON, nonCashRoundingTolerance);

    if (paid + PAYMENT_EPSILON < grandTotal) {
      throw new BadRequestException(
        'El pago no cubre el total de la venta, incluidos recargo e impuesto a las transacciones',
      );
    }
    if (nonCash > grandTotal + overpayTolerance) {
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

  private async resolveFallbackChangeLine(
    input: { tenantId: string; documentCurrency: string; changeCurrency?: string },
    change: number,
  ): Promise<Array<ChangeLineInput & { documentAmount: number }>> {
    const currency = normalizeCurrency(input.changeCurrency ?? input.documentCurrency);
    if (currency === input.documentCurrency) {
      return [{ currency, amount: change, documentAmount: change }];
    }
    const converted = await this.rates.convert({
      tenantId: input.tenantId,
      amount: change,
      fromCurrency: input.documentCurrency,
      toCurrency: currency,
    });
    return [{ currency, amount: round2(converted.amount), documentAmount: change }];
  }

  private async resolveChangeLines(input: {
    tenantId: string;
    sessionId: string;
    documentCurrency: string;
    baseCurrency: string;
    change: number;
    changeCurrency?: string;
    lines?: ChangeLineInput[];
    cashCurrencies: string[];
    roundingMode?: ChangeRoundingMode;
    availabilityConfirmed?: boolean;
  }): Promise<ResolvedChangeLine[]> {
    const change = round2(Math.max(0, input.change));
    if (change <= 0) return [];
    const explicitLines = Boolean(input.lines?.length);
    const requestedLines: Array<ChangeLineInput & { documentAmount?: number }> = explicitLines
      ? input.lines!
      : await this.resolveFallbackChangeLine(input, change);
    const cashCurrencies = new Set(
      input.cashCurrencies.map((currency) => normalizeCurrency(currency)),
    );
    const resolvedLines: ResolvedChangeLine[] = [];
    const stepByCurrency = new Map<string, number>();
    const combineMode = input.roundingMode === 'COMBINE_AVAILABLE_DENOMINATIONS';
    let documentTotal = 0;
    let deliveredDocumentTotal = 0;

    for (const line of requestedLines) {
      if (!Number.isFinite(line.amount) || line.amount <= 0) {
        throw new BadRequestException('Cada línea de vuelto debe tener un monto mayor a 0');
      }
      const currency = normalizeCurrency(line.currency);
      if (explicitLines && !cashCurrencies.has(currency) && line.acceptedByCustomer !== true) {
        throw new BadRequestException(
          'El cliente debe aceptar el vuelto en una moneda diferente a la del efectivo recibido',
        );
      }

      let roundingStep: number | null = null;
      let deliveredAmount = round6(line.amount);
      if (combineMode) {
        const physicalAmount = round6(
          Object.entries(line.denominationBreakdown ?? {}).reduce(
            (sum, [denomination, rawQuantity]) => sum + Number(denomination) * Number(rawQuantity),
            0,
          ),
        );
        this.assertDenominationBreakdownAmount(line.denominationBreakdown, physicalAmount);
        if (physicalAmount > line.amount + PAYMENT_EPSILON) {
          throw new BadRequestException(
            'El desglose de billetes del vuelto supera el monto de la línea',
          );
        }
        deliveredAmount = physicalAmount;
      } else if (input.roundingMode === 'FLOOR_TO_MIN_AVAILABLE_DENOMINATION') {
        if (!stepByCurrency.has(currency)) {
          stepByCurrency.set(
            currency,
            await this.resolveUsableDenominationStep(
              input.tenantId,
              input.sessionId,
              currency,
              input.availabilityConfirmed === true,
            ),
          );
        }
        roundingStep = stepByCurrency.get(currency)!;
        deliveredAmount = round6(Math.floor((line.amount + 1e-9) / roundingStep) * roundingStep);
        this.assertDenominationBreakdownAmount(line.denominationBreakdown, deliveredAmount);
      }

      const documentConversion =
        line.documentAmount !== undefined
          ? { amount: round6(line.documentAmount), rate: 1 }
          : currency === input.documentCurrency
            ? { amount: round6(line.amount), rate: 1 }
            : await this.rates.convert({
                tenantId: input.tenantId,
                amount: round6(line.amount),
                fromCurrency: currency,
                toCurrency: input.documentCurrency,
              });
      const baseConversion =
        currency === input.baseCurrency
          ? { amount: round6(line.amount), rate: 1 }
          : await this.rates.convert({
              tenantId: input.tenantId,
              amount: round6(line.amount),
              fromCurrency: currency,
              toCurrency: input.baseCurrency,
            });
      const deliveredDocumentConversion = !combineMode
        ? null
        : currency === input.documentCurrency
          ? { amount: deliveredAmount, rate: 1 }
          : await this.rates.convert({
              tenantId: input.tenantId,
              amount: deliveredAmount,
              fromCurrency: currency,
              toCurrency: input.documentCurrency,
            });
      const deliveredBaseConversion = !combineMode
        ? null
        : currency === input.baseCurrency
          ? { amount: deliveredAmount, rate: 1 }
          : await this.rates.convert({
              tenantId: input.tenantId,
              amount: deliveredAmount,
              fromCurrency: currency,
              toCurrency: input.baseCurrency,
            });
      const rate = Number(baseConversion.rate) > 0 ? Number(baseConversion.rate) : 1;
      const deliveredFactor = line.amount > 0 ? deliveredAmount / line.amount : 0;
      const documentAmount = round2(documentConversion.amount);
      const baseAmount = round2(baseConversion.amount);
      const deliveredDocumentAmount = round2(
        deliveredDocumentConversion?.amount ?? documentAmount * deliveredFactor,
      );
      const deliveredBaseAmount = round2(
        deliveredBaseConversion?.amount ?? baseAmount * deliveredFactor,
      );
      resolvedLines.push({
        ...line,
        currency,
        amount: round6(line.amount),
        exchangeRate: round2(rate),
        baseAmount,
        documentAmount,
        deliveredAmount: round2(deliveredAmount),
        deliveredBaseAmount,
        deliveredDocumentAmount,
        roundingStep,
        roundingAdjustment: round2(line.amount - deliveredAmount),
      });
      documentTotal = round2(documentTotal + documentAmount);
      deliveredDocumentTotal = round2(deliveredDocumentTotal + deliveredDocumentAmount);
    }

    if (combineMode) {
      if (documentTotal + PAYMENT_EPSILON < change) {
        throw new BadRequestException('El vuelto debe cubrir exactamente el excedente cobrado');
      }
      if (deliveredDocumentTotal <= 0) {
        throw new BadRequestException('Debes registrar los billetes entregados como vuelto');
      }
      if (deliveredDocumentTotal > change + PAYMENT_EPSILON) {
        throw new BadRequestException('El vuelto entregado no puede superar el excedente cobrado');
      }
    } else if (Math.abs(documentTotal - change) > PAYMENT_EPSILON + 0.01) {
      throw new BadRequestException('El vuelto debe cubrir exactamente el excedente cobrado');
    }
    return resolvedLines;
  }

  private async resolveUsableDenominationStep(
    tenantId: string,
    sessionId: string,
    currency: string,
    availabilityConfirmed: boolean,
  ): Promise<number> {
    const normalizedCurrency = normalizeCurrency(currency);
    const catalog = await this.prisma.cashDenomination.findMany({
      where: { tenantId, currency: normalizedCurrency, isActive: true },
      select: { denomValue: true },
    });
    const activeValues = catalog
      .map((entry: { denomValue: unknown }) => Number(entry.denomValue))
      .filter((value: number) => Number.isFinite(value) && value > 0);
    if (activeValues.length === 0) {
      throw new BadRequestException(
        `No hay denominaciones activas para dar vuelto en ${normalizedCurrency}`,
      );
    }

    const openingCounts = await this.prisma.cashDenominationCount.findMany({
      where: { tenantId, sessionId, countType: 'OPENING', currency: normalizedCurrency },
      select: { denomValue: true, quantity: true },
    });
    if (openingCounts.length === 0) {
      if (!availabilityConfirmed) {
        throw new BadRequestException(
          'Confirma manualmente la disponibilidad de billetes sin conteo inicial para el vuelto',
        );
      }
      return Math.min(...activeValues);
    }

    const availableByDenomination = new Map<number, number>();
    for (const count of openingCounts) {
      const denomination = Number(count.denomValue);
      availableByDenomination.set(
        denomination,
        (availableByDenomination.get(denomination) ?? 0) + Number(count.quantity),
      );
    }
    const movements = await this.prisma.cashMovement.findMany({
      where: { sessionId, currency: normalizedCurrency },
      select: { type: true, denominationBreakdown: true },
    });
    for (const movement of movements) {
      const breakdown = movement.denominationBreakdown;
      if (!breakdown || typeof breakdown !== 'object' || Array.isArray(breakdown)) continue;
      const sign = String(movement.type).toLowerCase() === 'in' ? 1 : -1;
      for (const [denomination, rawQuantity] of Object.entries(
        breakdown as Record<string, unknown>,
      )) {
        const value = Number(denomination);
        const quantity = Number(rawQuantity);
        if (!Number.isFinite(value) || !Number.isFinite(quantity) || quantity === 0) continue;
        availableByDenomination.set(
          value,
          (availableByDenomination.get(value) ?? 0) + sign * quantity,
        );
      }
    }

    const usableValues = activeValues.filter(
      (value: number) => (availableByDenomination.get(value) ?? 0) > 0,
    );
    if (usableValues.length === 0) {
      throw new BadRequestException(
        `No hay billetes disponibles para dar vuelto en ${normalizedCurrency}`,
      );
    }
    return Math.min(...usableValues);
  }

  private async assertCashReceivedMatchesDenominations(input: {
    tenantId: string;
    currency: string;
    amount: number;
    breakdown?: Record<string, number>;
  }): Promise<void> {
    const currency = normalizeCurrency(input.currency);
    const amount = round2(input.amount);

    if (input.breakdown) {
      this.assertDenominationBreakdownAmount(input.breakdown, amount, 'efectivo recibido');
    }

    const stepCents = await this.resolveDenominationStepCents(input.tenantId, currency);
    if (!stepCents) return;

    const amountCents = Math.round(amount * 100);
    if (amountCents % stepCents !== 0) {
      const step = stepCents / 100;
      throw new BadRequestException(
        `El efectivo en ${currency} solo acepta múltiplos de ${step.toFixed(2)}; monto ${amount.toFixed(2)} ${currency}`,
      );
    }
  }

  private async resolveDenominationStepCents(
    tenantId: string,
    currency: string,
  ): Promise<number | null> {
    const catalog = await this.prisma.cashDenomination.findMany({
      where: { tenantId, currency, isActive: true },
      select: { denomValue: true },
    });

    let gcd = 0;
    for (const entry of catalog as Array<{ denomValue: unknown }>) {
      const cents = Math.round(Number(entry.denomValue) * 100);
      if (!Number.isFinite(cents) || cents <= 0) continue;
      gcd = gcd === 0 ? cents : this.greatestCommonDivisor(gcd, cents);
    }
    return gcd || null;
  }

  private greatestCommonDivisor(a: number, b: number): number {
    let x = Math.abs(a);
    let y = Math.abs(b);
    while (y) {
      [x, y] = [y, x % y];
    }
    return x;
  }

  private assertDenominationBreakdownAmount(
    breakdown: Record<string, number> | undefined,
    amount: number,
    context = 'vuelto',
  ): void {
    if (!breakdown) return;
    let total = 0;
    for (const [denomination, rawQuantity] of Object.entries(breakdown)) {
      const value = Number(denomination);
      const quantity = Number(rawQuantity);
      if (!(value > 0) || !Number.isInteger(quantity) || quantity < 0) {
        throw new BadRequestException(`El desglose de billetes del ${context} no es válido`);
      }
      total = round2(total + value * quantity);
    }
    if (Math.abs(total - round2(amount)) > PAYMENT_EPSILON + 0.01) {
      throw new BadRequestException(
        `El desglose de billetes del ${context} no coincide con el monto`,
      );
    }
  }

  private async assertChangeDenominationsAvailable(
    tenantId: string,
    sessionId: string,
    lines: ResolvedChangeLine[],
  ): Promise<void> {
    const requestedByKey = new Map<string, number>();
    for (const line of lines) {
      if (!line.denominationBreakdown) continue;
      for (const [denomination, rawQuantity] of Object.entries(line.denominationBreakdown)) {
        const quantity = Number(rawQuantity);
        if (!(quantity > 0)) continue;
        const key = `${normalizeCurrency(line.currency)}:${Number(denomination)}`;
        requestedByKey.set(key, (requestedByKey.get(key) ?? 0) + quantity);
      }
    }
    if (requestedByKey.size === 0) return;

    const openingCounts = await this.prisma.cashDenominationCount.findMany({
      where: { tenantId, sessionId, countType: 'OPENING' },
      select: { currency: true, denomValue: true, quantity: true },
    });
    if (openingCounts.length === 0) return;

    const availableByKey = new Map<string, number>();
    for (const count of openingCounts) {
      const key = `${normalizeCurrency(count.currency)}:${Number(count.denomValue)}`;
      availableByKey.set(key, (availableByKey.get(key) ?? 0) + Number(count.quantity));
    }
    const movements = await this.prisma.cashMovement.findMany({
      where: { sessionId },
      select: { type: true, currency: true, denominationBreakdown: true },
    });
    for (const movement of movements) {
      const breakdown = movement.denominationBreakdown;
      if (!breakdown || typeof breakdown !== 'object' || Array.isArray(breakdown)) continue;
      const sign = String(movement.type).toLowerCase() === 'in' ? 1 : -1;
      const currency = normalizeCurrency(movement.currency);
      for (const [denomination, rawQuantity] of Object.entries(
        breakdown as Record<string, unknown>,
      )) {
        const quantity = Number(rawQuantity);
        if (!Number.isFinite(quantity) || quantity === 0) continue;
        const key = `${currency}:${Number(denomination)}`;
        availableByKey.set(key, (availableByKey.get(key) ?? 0) + sign * quantity);
      }
    }

    for (const [key, requested] of requestedByKey.entries()) {
      if ((availableByKey.get(key) ?? 0) + 1e-9 < requested) {
        const [currency, denomination] = key.split(':');
        throw new BadRequestException(
          `No hay suficientes billetes de ${denomination} ${currency} para el vuelto`,
        );
      }
    }
  }

  private async resolveClientId(tenantId: string, clientId?: string | null): Promise<string> {
    if (!clientId || !UUID_PATTERN.test(clientId)) return this.ensureWalkInClient(tenantId);
    const client = await this.prisma.client.findFirst({
      where: { id: clientId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (client) return client.id;

    const partner = await this.prisma.partner.findFirst({
      where: { id: clientId, tenantId, deletedAt: null, roles: { some: { role: 'CUSTOMER' } } },
      select: { id: true, legalName: true, taxIdValue: true },
    });
    if (!partner)
      throw new BadRequestException('Selected client no longer exists. Please search again.');

    const mirrored = await this.prisma.client.upsert({
      where: { id: partner.id },
      update: {},
      create: {
        id: partner.id,
        tenantId,
        documentId: `PARTNER-${partner.id}`,
        legalName: partner.legalName,
        taxId: partner.taxIdValue ?? '',
      },
      select: { id: true },
    });
    return mirrored.id;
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
