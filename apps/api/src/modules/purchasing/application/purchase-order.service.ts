import { randomUUID } from 'node:crypto';

import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';

import { AuditService } from '@/common/audit/audit.service';
import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { normalizeCurrency } from '@/common/utils/currency';
import type { PartnerTaxRegime } from '@/core/business-partners/domain/partner.entity';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CreateDocumentUseCase } from '@/modules/document-engine/application/create-document.use-case';
import { DocumentType } from '@/modules/document-engine/domain/document.entity';

import {
  purchaseOrderStateMachine,
  type PurchaseOrderLifecycleStatus,
} from '../domain/purchase-order-state-machine';
import {
  IPurchasingRepository,
  PURCHASING_REPOSITORY,
  ReceiptContext,
  ReceiptGuide,
  ReceiptLine,
} from '../domain/purchasing.repository.interface';
import { PriceListService } from './price-list.service';
import {
  PurchasingFiscalService,
  type PurchasingFiscalResult,
  type PurchasingTaxInput,
} from './purchasing-fiscal.service';
import { PurchasingFxService } from './purchasing-fx.service';

export interface CreatePurchaseOrderLineInput {
  productId: string;
  warehouseId: string;
  quantity: number;
  unitCost: number;
  taxRate?: number;
  discountRate?: number;
  description?: string;
  unitOfMeasure?: string;
  conversionFactor?: number;
  priceSource?: 'LIST' | 'MANUAL';
  priceListRevisionId?: string;
  note?: string;
  taxes?: PurchasingTaxInput[];
}

export interface CreatePurchaseOrderInput {
  tenantId: string;
  createdById: string;
  documentId?: string;
  vendorId: string;
  subtotal: number;
  taxAmount: number;
  total: number;
  currency: string;
  notes?: string;
  expectedDate?: string;
  status?: 'draft' | 'pending' | 'issued';
  lines?: CreatePurchaseOrderLineInput[];
  manualRate?: number;
  rateReason?: string;
  approvedByUserId?: string | null;
  withholdingsEnabled?: boolean;
  supplierContributorType?: string;
  supplierTaxRegime?: PartnerTaxRegime;
  supplierTaxIdValue?: string;
  supplierTaxIdCountry?: string;
  supplierTaxIdType?: string;
  supplierFiscalCondition?: string;
  paymentTerms?: string;
  issueDate?: string;
  supplierQuoteReference?: string;
  baseCurrency?: string;
  baseTotal?: number;
  globalDiscountRate?: number;
  globalDiscountAmount?: number;
  withholdingAmount?: number;
  supplierNotes?: string;
  internalNotes?: string;
}

@Injectable()
export class PurchaseOrderService {
  constructor(
    @Inject(PURCHASING_REPOSITORY) private readonly repo: IPurchasingRepository,
    private readonly _eventEmitter: EventEmitter2,
    private readonly createDocument: CreateDocumentUseCase,
    private readonly prisma: PrismaService,
    private readonly fx: PurchasingFxService,
    private readonly fiscal: PurchasingFiscalService,
    private readonly audit: AuditService,
    @Optional() private readonly idempotency?: OperationIdempotencyService,
    @Optional() private readonly priceLists?: PriceListService,
  ) {}

  async create(data: CreatePurchaseOrderInput) {
    const currency = normalizeCurrency(data.currency);
    const rawLines = data.lines?.length ? data.lines : undefined;
    const pricing =
      rawLines && this.priceLists
        ? await this.priceLists.resolvePrices(
            data.tenantId,
            data.vendorId,
            [...new Set(rawLines.map((line) => line.productId))],
            currency,
            data.issueDate,
          )
        : [];
    const pricesByProduct = new Map(pricing.map((price) => [price.productId, price]));
    const productIds = [...new Set(rawLines?.map((line) => line.productId) ?? [])];
    const products = productIds.length
      ? await this.prisma.product.findMany({
          where: { tenantId: data.tenantId, id: { in: productIds } },
          select: { id: true, baseUnit: true, purchaseUnit: true, conversionFactor: true },
        })
      : [];
    const productsById = new Map(products.map((product) => [product.id, product]));
    const lines = rawLines?.map((line) => {
      const listPrice = pricesByProduct.get(line.productId);
      const product = productsById.get(line.productId);
      const isListPrice = line.priceSource === 'LIST' || (!line.priceSource && !!listPrice);

      if (isListPrice) {
        if (
          !listPrice ||
          (listPrice.minQuantity != null && line.quantity < listPrice.minQuantity)
        ) {
          throw new BadRequestException(
            'No applicable supplier price-list price for this quantity',
          );
        }
        if (line.priceListRevisionId && line.priceListRevisionId !== listPrice.revisionId) {
          throw new ConflictException('Supplier price list changed; refresh the order price');
        }
        if (line.unitOfMeasure && line.unitOfMeasure !== listPrice.purchaseUnit) {
          throw new BadRequestException('Purchase unit does not match the supplier price list');
        }
        if (line.conversionFactor != null && line.conversionFactor !== listPrice.conversionFactor) {
          throw new BadRequestException(
            'Purchase conversion factor does not match the supplier price list',
          );
        }
        if (Math.abs(line.unitCost - listPrice.unitPrice) > 0.0001) {
          throw new ConflictException('Supplier price list changed; refresh the order price');
        }
        return {
          ...line,
          unitCost: listPrice.unitPrice,
          unitOfMeasure: listPrice.purchaseUnit,
          conversionFactor: listPrice.conversionFactor,
          priceSource: 'LIST' as const,
          priceListRevisionId: listPrice.revisionId,
        };
      }

      if (line.priceSource === 'LIST') {
        throw new BadRequestException('The requested supplier price list is no longer applicable');
      }
      if (!Number.isFinite(line.unitCost) || line.unitCost <= 0) {
        throw new BadRequestException('Enter an explicit positive supplier quote price');
      }
      if (!data.supplierQuoteReference?.trim() && !line.note?.trim()) {
        throw new BadRequestException(
          'A supplier quote reference or line note is required for a manual price',
        );
      }

      const purchaseUnit = line.unitOfMeasure?.trim() || product?.purchaseUnit || product?.baseUnit;
      if (!purchaseUnit) throw new BadRequestException('Purchase unit is required');
      const conversionFactor =
        line.conversionFactor ??
        (purchaseUnit === product?.purchaseUnit
          ? Number(product.conversionFactor ?? 1)
          : purchaseUnit === product?.baseUnit
            ? 1
            : undefined);
      if (!Number.isFinite(conversionFactor) || Number(conversionFactor) <= 0) {
        throw new BadRequestException(
          'A valid conversion factor is required for the quoted purchase unit',
        );
      }

      return {
        ...line,
        unitOfMeasure: purchaseUnit,
        conversionFactor: Number(conversionFactor),
        priceSource: 'MANUAL' as const,
        priceListRevisionId: listPrice?.revisionId,
      };
    });
    if (lines) await this.repo.validateOrderLines(data.tenantId, data.vendorId, lines);

    const fiscal = lines
      ? await this.fiscal.calculate({
          tenantId: data.tenantId,
          currency,
          lines,
          withholdingsEnabled: data.withholdingsEnabled,
          supplierContributorType: data.supplierContributorType,
          supplierTaxRegime: data.supplierTaxRegime,
          globalDiscountRate: data.globalDiscountRate,
        })
      : null;
    const globalDiscountRate = data.globalDiscountRate ?? 0;
    const totals = fiscal
      ? {
          subtotal: fiscal.subtotal,
          taxAmount: fiscal.taxAmount,
          total: fiscal.total,
          globalDiscountRate,
          globalDiscountAmount: fiscal.globalDiscountAmount ?? 0,
          withholdingAmount: fiscal.withholdingAmount ?? 0,
        }
      : {
          subtotal: data.subtotal,
          taxAmount: data.taxAmount,
          total: data.total,
          globalDiscountRate,
          globalDiscountAmount: data.globalDiscountAmount ?? 0,
          withholdingAmount: data.withholdingAmount ?? 0,
        };

    const fx = await this.fx.resolve({
      tenantId: data.tenantId,
      currency,
      manualRate: data.manualRate,
      rateReason: data.rateReason,
      approvedByUserId: data.approvedByUserId,
    });
    const baseCurrency = normalizeCurrency(fx.baseCurrency ?? data.baseCurrency);
    const baseTotal = new Prisma.Decimal(totals.total)
      .mul(new Prisma.Decimal(fx.exchangeRate.toString()))
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      .toNumber();
    const document = data.documentId
      ? undefined
      : await this.createPurchaseDocument({
          tenantId: data.tenantId,
          createdById: data.createdById,
          currency,
          notes: data.notes,
          lines,
          fiscal,
          ...totals,
        });
    const documentId = data.documentId ?? document!.id;
    const expectedDate =
      data.expectedDate ?? (await this.defaultExpectedDate(data.tenantId, data.vendorId));

    return this.prisma.$transaction(async (tx) => {
      const order = await this.repo.createOrder({
        tenantId: data.tenantId,
        documentId,
        vendorId: data.vendorId,
        status: data.status ?? 'pending',
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        total: totals.total,
        currency,
        notes: data.notes ?? data.supplierNotes,
        expectedDate,
        supplierTaxIdValue: data.supplierTaxIdValue,
        supplierTaxIdCountry: data.supplierTaxIdCountry,
        supplierTaxIdType: data.supplierTaxIdType,
        supplierFiscalCondition: data.supplierFiscalCondition,
        paymentTerms: data.paymentTerms,
        issueDate: data.issueDate,
        supplierQuoteReference: data.supplierQuoteReference,
        baseCurrency,
        baseTotal,
        globalDiscountRate: totals.globalDiscountRate,
        globalDiscountAmount: totals.globalDiscountAmount,
        withholdingAmount: totals.withholdingAmount,
        supplierNotes: data.supplierNotes ?? data.notes,
        internalNotes: data.internalNotes,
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

      if (fiscal) {
        const documentLines = await tx.documentLine.findMany({
          where: { documentId, document: { tenantId: data.tenantId } },
          orderBy: { lineNumber: 'asc' },
          select: { id: true, lineNumber: true },
        });
        if (lines && documentLines.length !== lines.length) {
          throw new ConflictException('Purchase order lines do not match the generated document');
        }
        for (const [index, documentLine] of documentLines.entries()) {
          const line = lines?.[index];
          if (!line) continue;
          await tx.documentLine.update({
            where: { id: documentLine.id },
            data: {
              unitPriceSnapshot: line.unitCost,
              priceCurrency: currency,
              exchangeRateSnapshot: fx.exchangeRate,
              unitOfMeasure: line.unitOfMeasure,
              purchaseConversionFactor: line.conversionFactor,
              purchasePriceSource: line.priceSource,
              purchasePriceRevisionId: line.priceListRevisionId ?? null,
              priceOverrideReason:
                line.priceSource === 'MANUAL'
                  ? line.note?.trim() || data.supplierQuoteReference?.trim() || null
                  : null,
            },
          });
        }
        if (documentLines.length) {
          await tx.purchaseOrderLineTax.deleteMany({
            where: {
              tenantId: data.tenantId,
              lineId: { in: documentLines.map((line) => line.id) },
            },
          });
          const taxData = documentLines.flatMap((line, index) =>
            (fiscal.lines[index]?.taxes ?? []).map((tax) => ({
              tenantId: data.tenantId,
              lineId: line.id,
              taxType: tax.taxType,
              baseImponible: tax.baseImponible,
              percentage: tax.percentage,
              amount: tax.amount,
              isWithholding: tax.isWithholding,
            })),
          );
          if (taxData.length) await tx.purchaseOrderLineTax.createMany({ data: taxData });
        }
      }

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
            approvedByUserId: fx.approvedByUserId,
            rateSource: fx.rateSource,
          },
          tx,
        });
      }

      return order;
    });
  }

  private async createPurchaseDocument(data: {
    tenantId: string;
    createdById: string;
    subtotal: number;
    taxAmount: number;
    currency: string;
    notes?: string;
    lines?: CreatePurchaseOrderLineInput[];
    fiscal?: PurchasingFiscalResult | null;
  }) {
    const taxRate = data.subtotal > 0 ? (data.taxAmount / data.subtotal) * 100 : 0;
    const lines = data.lines?.length
      ? data.lines.map((line, index) => {
          const lineTaxes = line.taxes?.length ? line.taxes : data.fiscal?.lines[index]?.taxes;
          const vatTax = lineTaxes?.find(
            (tax) => tax.taxType === 'IVA_DEBIT' && !tax.isWithholding,
          );
          return {
            description: line.description ?? 'Purchase order line',
            quantity: line.quantity,
            unitPrice: line.unitCost,
            taxRate: vatTax ? Number(vatTax.percentage) : (line.taxRate ?? 0),
            taxes: lineTaxes?.map((tax) => ({
              taxType: tax.taxType,
              percentage: Number(tax.percentage),
              isWithholding: Boolean(tax.isWithholding),
            })),
            discountRate: line.discountRate,
            productId: line.productId,
            warehouseId: line.warehouseId,
            unitOfMeasure: line.unitOfMeasure,
            note: line.note,
          };
        })
      : [{ description: 'Purchase order', quantity: 1, unitPrice: data.subtotal, taxRate }];
    return this.createDocument.execute(
      {
        documentType: DocumentType.PURCHASE_ORDER,
        currency: data.currency,
        notes: data.notes,
        lines,
      },
      { tenantId: data.tenantId, userId: data.createdById },
    );
  }

  private async defaultExpectedDate(
    tenantId: string,
    vendorId: string,
  ): Promise<string | undefined> {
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
    if (!order || (tenantId && order.tenantId !== tenantId))
      throw new NotFoundException('Purchase order not found');
    return { ...order, lines: await this.repo.findOrderLines(id, order.tenantId) };
  }

  async update(
    id: string,
    data: Partial<{
      vendorId: string;
      subtotal: number;
      taxAmount: number;
      total: number;
      currency: string;
      notes: string;
      expectedDate: string;
      status: string;
      supplierTaxIdValue: string;
      supplierTaxIdCountry: string;
      supplierTaxIdType: string;
      supplierFiscalCondition: string;
      paymentTerms: string;
      issueDate: string;
      supplierQuoteReference: string;
      baseCurrency: string;
      baseTotal: number;
      globalDiscountRate: number;
      globalDiscountAmount: number;
      withholdingAmount: number;
      supplierNotes: string;
      internalNotes: string;
    }>,
    tenantId?: string,
    updatedById?: string,
  ) {
    const order = await this.repo.findOrderById(id);
    if (!order) throw new NotFoundException('Purchase order not found');

    if (tenantId && order.tenantId !== tenantId)
      throw new NotFoundException('Purchase order not found');
    if (data.status && data.status !== order.status)
      throw new BadRequestException('Use purchase order lifecycle actions to change status');
    const updateData: any = { ...data };
    if (data.currency) updateData.currency = normalizeCurrency(data.currency);
    if (data.baseCurrency) updateData.baseCurrency = normalizeCurrency(data.baseCurrency);
    if (data.expectedDate) updateData.expectedDate = new Date(data.expectedDate);
    if (data.issueDate) updateData.issueDate = new Date(data.issueDate);

    return this.repo.updateOrder(id, { ...updateData, updatedById });
  }

  async transitionStatus(id: string, status: string, tenantId?: string, _userId?: string) {
    const order = await this.repo.findOrderById(id);
    if (!order || (tenantId && order.tenantId !== tenantId))
      throw new NotFoundException('Purchase order not found');
    if (!['issued', 'cancelled'].includes(status)) {
      throw new BadRequestException(
        'Use the dedicated purchase order lifecycle action for this status',
      );
    }
    if (
      !purchaseOrderStateMachine.canTransition(
        order.status as PurchaseOrderLifecycleStatus,
        status as PurchaseOrderLifecycleStatus,
      )
    ) {
      throw new BadRequestException(
        `Cannot transition purchase order from ${order.status} to ${status}`,
      );
    }
    if (status === 'cancelled') {
      if (
        ['partial', 'received', 'invoiced', 'closed'].includes(order.status) ||
        (await this.repo.hasOpenInvoicesForOrder(order.tenantId, id)) ||
        (await this.repo.hasOpenReturnsForOrder(order.tenantId, id))
      ) {
        throw new BadRequestException(
          'Purchase orders with receipts, invoices, or returns cannot be cancelled',
        );
      }
      const receivedLines = await this.prisma.documentLine.findMany({
        where: { documentId: order.documentId },
        select: { receivedQuantity: true },
      });
      if (receivedLines.some((line) => Number(line.receivedQuantity ?? 0) > 0)) {
        throw new BadRequestException(
          'A purchase order with received quantities cannot be cancelled',
        );
      }
    }
    const updated = await this.repo.transitionOrderStatus(id, order.tenantId, order.status, status);
    if (!updated) throw new ConflictException('Purchase order status changed; reload and retry');
    return updated;
  }

  async delete(id: string, tenantId?: string) {
    const order = await this.repo.findOrderById(id);
    if (!order || (tenantId && order.tenantId !== tenantId))
      throw new NotFoundException('Purchase order not found');
    if (['partial', 'received'].includes(order.status))
      throw new BadRequestException('Received orders cannot be deleted');
    await this.repo.deleteOrder(id);
  }

  async approve(id: string, tenantId?: string, _userId?: string, operationId?: string) {
    const order = await this.repo.findOrderById(id);
    if (!order || (tenantId && order.tenantId !== tenantId))
      throw new NotFoundException('Purchase order not found');

    const claim =
      operationId && this.idempotency
        ? {
            tenantId: order.tenantId,
            operationType: 'purchasing.order.confirm',
            operationId,
            payloadHash: OperationIdempotencyService.hashPayload({
              id,
              tenantId: order.tenantId,
              status: order.status,
            }),
          }
        : null;
    if (claim) {
      const { replay, resultRef } = await this.idempotency!.claim(claim);
      if (replay) {
        if (!resultRef) throw new ConflictException('operationId is still being processed');
        const cached = OperationIdempotencyService.parseResult<any>(resultRef);
        if (cached) return cached;
        const found = await this.repo.findOrderById(id);
        if (found?.tenantId === order.tenantId) return found;
        throw new ConflictException('operationId was already used for a different result');
      }
    }

    try {
      if (!['pending', 'issued'].includes(order.status)) {
        throw new BadRequestException('Only issued purchase orders can be approved');
      }
      const updated = await this.repo.transitionOrderStatus(
        id,
        order.tenantId,
        order.status,
        'approved',
      );
      if (!updated) throw new ConflictException('Purchase order status changed; reload and retry');
      if (claim) await this.idempotency!.complete(claim, JSON.stringify(updated));
      return updated;
    } catch (error) {
      if (claim) await this.idempotency!.release(claim);
      throw error;
    }
  }

  async markInTransit(id: string, tenantId?: string) {
    const order = await this.repo.findOrderById(id);
    if (!order || (tenantId && order.tenantId !== tenantId))
      throw new NotFoundException('Purchase order not found');
    const updated = await this.repo.transitionOrderStatus(
      id,
      order.tenantId,
      'approved',
      'in_transit',
    );
    if (!updated)
      throw new BadRequestException('Only approved purchase orders can be marked in transit');
    return updated;
  }

  async returnOrder(
    id: string,
    data: {
      reason: string;
      reasonCode?: string;
      resolution?: string;
      supplierCreditNo?: string;
      warehouseId?: string;
      subtotal: number;
      taxAmount: number;
      total: number;
      lines: Array<{
        purchaseOrderLineId: string;
        productId?: string;
        warehouseId?: string;
        quantity: number;
        unitPrice: number;
      }>;
      userId?: string;
    },
    tenantId?: string,
  ) {
    const order = await this.repo.findOrderById(id);
    if (!order || (tenantId && order.tenantId !== tenantId))
      throw new NotFoundException('Purchase order not found');
    if (!['partial', 'received', 'invoiced'].includes(order.status)) {
      throw new BadRequestException(
        'Only partially or fully received purchase orders can be returned',
      );
    }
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

  async receive(
    id: string,
    dto?: { operationId?: string; lines: ReceiptLine[]; dispatchGuide?: ReceiptGuide },
    context?: ReceiptContext,
  ) {
    if (!dto?.lines?.length)
      throw new BadRequestException('At least one received line is required');
    const seen = new Set<string>();
    for (const line of dto.lines) {
      const validQuantity =
        Number.isFinite(line.quantity) &&
        line.quantity > 0 &&
        Math.abs(line.quantity * 10000 - Math.round(line.quantity * 10000)) <= 1e-7;
      const damaged = line.damagedQuantity ?? 0;
      const validDamaged =
        Number.isFinite(damaged) &&
        damaged >= 0 &&
        damaged <= line.quantity &&
        Math.abs(damaged * 10000 - Math.round(damaged * 10000)) <= 1e-7;
      const validUnitCost =
        line.unitCost === undefined ||
        (Number.isFinite(line.unitCost) &&
          line.unitCost > 0 &&
          Math.abs(line.unitCost * 10000 - Math.round(line.unitCost * 10000)) <= 1e-7);
      if (
        !line.lineId ||
        seen.has(line.lineId) ||
        !validQuantity ||
        !validDamaged ||
        !validUnitCost
      ) {
        throw new BadRequestException(
          'Receipt lines require unique lines, valid quantities, damage and unit cost',
        );
      }
      seen.add(line.lineId);
    }
    if (!context) throw new BadRequestException('Receipt tenant and actor are required');

    const operationId = dto.operationId ?? randomUUID();
    const { lines: receivedLines, dispatchGuide } = dto;
    const claim = this.idempotency
      ? {
          tenantId: context.tenantId,
          operationType: 'purchasing.receipt',
          operationId,
          payloadHash: OperationIdempotencyService.hashPayload({
            id,
            lines: receivedLines,
            dispatchGuide,
          }),
        }
      : null;
    if (claim) {
      const { replay, resultRef } = await this.idempotency!.claim(claim);
      if (replay) {
        if (!resultRef) throw new ConflictException('operationId is still being processed');
        const cached = OperationIdempotencyService.parseResult<any>(resultRef);
        if (cached) return cached;
        const found = await this.repo.findOrderById(id);
        if (found && found.tenantId === context.tenantId) return found;
        if (!found) return { id, status: 'received' };
        throw new ConflictException('operationId was already used for a different result');
      }
    }

    try {
      const result = await this.repo.receiveOrder(
        id,
        {
          operationId,
          lines: dto.lines,
          dispatchGuide: dto.dispatchGuide,
        },
        context,
      );
      if (claim) await this.idempotency!.complete(claim, JSON.stringify(result.order));
      return result.order;
    } catch (error) {
      if (claim) await this.idempotency!.release(claim);
      throw error;
    }
  }

  async completeReceive(
    id: string,
    dto: { operationId?: string; dispatchGuide?: ReceiptGuide } = {},
    context?: ReceiptContext,
  ) {
    if (!context) throw new BadRequestException('Receipt tenant and actor are required');

    const operationId = dto.operationId ?? randomUUID();
    const claim = this.idempotency
      ? {
          tenantId: context.tenantId,
          operationType: 'purchasing.order.receive',
          operationId,
          payloadHash: OperationIdempotencyService.hashPayload({
            id,
            complete: true,
            dispatchGuide: dto.dispatchGuide ?? null,
          }),
        }
      : null;
    if (claim) {
      const { replay, resultRef } = await this.idempotency!.claim(claim);
      if (replay) {
        if (!resultRef) throw new ConflictException('operationId is still being processed');
        const cached = OperationIdempotencyService.parseResult<any>(resultRef);
        if (cached) return cached;
        const found = await this.repo.findOrderById(id);
        if (found && found.tenantId === context.tenantId) return found;
        if (!found) return { id, status: 'received' };
        throw new ConflictException('operationId was already used for a different result');
      }
    }

    try {
      const result = await this.repo.receiveOrder(
        id,
        {
          operationId,
          complete: true,
          dispatchGuide: dto.dispatchGuide,
        },
        context,
      );
      if (claim) await this.idempotency!.complete(claim, JSON.stringify(result.order));
      return result.order;
    } catch (error) {
      if (claim) await this.idempotency!.release(claim);
      throw error;
    }
  }
}
