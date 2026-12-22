import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { PurchaseOrderService } from '@/modules/purchasing/application/purchase-order.service';

import { InvoiceScan } from '../domain/invoice-scan.entity';
import {
  INVOICE_SCANS_REPOSITORY,
  InvoiceScanRepository,
} from '../domain/invoice-scan.repository.interface';
import { NormalizedDraft } from './invoice-normalization.service';

export interface ApplyInvoiceScanResult {
  scan: InvoiceScan;
  purchaseOrderId: string;
  documentId: string;
}

interface ApplyInvoiceScanStoredResult {
  scan: ReturnType<InvoiceScan['toJSON']>;
  purchaseOrderId: string;
  documentId: string;
}

@Injectable()
export class ApplyInvoiceScanUseCase {
  constructor(
    @Inject(INVOICE_SCANS_REPOSITORY)
    private readonly scans: InvoiceScanRepository,
    private readonly purchaseOrders: PurchaseOrderService,
    private readonly prisma: PrismaService,
    private readonly idempotency: OperationIdempotencyService,
  ) {}

  async execute(
    tenantId: string,
    scanId: string,
    userId: string,
    warehouseId?: string,
  ): Promise<ApplyInvoiceScanResult> {
    const scan = await this.scans.findById(tenantId, scanId);
    if (!scan) {
      throw new NotFoundException('Invoice scan not found');
    }

    if (scan.data.status === 'APPLIED' && scan.data.appliedDocumentId) {
      const order = await this.prisma.purchaseOrder.findFirst({
        where: { tenantId, documentId: scan.data.appliedDocumentId },
        select: { id: true, documentId: true },
      });
      return {
        scan,
        purchaseOrderId: order?.id ?? '',
        documentId: scan.data.appliedDocumentId,
      };
    }

    const claim = {
      tenantId,
      operationType: 'invoice-scan-apply',
      operationId: scanId,
      payloadHash: OperationIdempotencyService.hashPayload({
        scanId,
        tenantId,
        warehouseId: warehouseId ?? null,
      }),
    };
    const claimed = await this.idempotency.claim(claim);
    if (claimed.replay) {
      const replay = OperationIdempotencyService.parseResult<ApplyInvoiceScanStoredResult>(
        claimed.resultRef,
      );
      if (replay) {
        const replayScan = await this.scans.findById(tenantId, scanId);
        return {
          scan: replayScan ?? scan,
          purchaseOrderId: replay.purchaseOrderId,
          documentId: replay.documentId,
        };
      }

      // Crash-recovery: PO may exist but scan wasn't marked APPLIED.
      const existingOrder = await this.prisma.purchaseOrder.findFirst({
        where: { tenantId, supplierQuoteReference: `invoice-scan:${scanId}` },
        select: { id: true, documentId: true },
        orderBy: { createdAt: 'desc' },
      });
      if (existingOrder?.documentId) {
        const healed = await this.scans.update(tenantId, scanId, {
          status: 'APPLIED',
          appliedDocumentId: existingOrder.documentId,
          error: null,
        });
        const result = {
          scan: healed,
          purchaseOrderId: existingOrder.id,
          documentId: existingOrder.documentId,
        };
        await this.idempotency.complete(
          claim,
          JSON.stringify({
            scan: healed.toJSON(),
            purchaseOrderId: result.purchaseOrderId,
            documentId: result.documentId,
          } satisfies ApplyInvoiceScanStoredResult),
        );
        return result;
      }
      await this.idempotency.release(claim);
    }

    // Re-read after claim to avoid TOCTOU.
    const fresh = await this.scans.findById(tenantId, scanId);
    if (!fresh) {
      await this.idempotency.release(claim);
      throw new NotFoundException('Invoice scan not found');
    }
    if (fresh.data.status === 'APPLIED' && fresh.data.appliedDocumentId) {
      const existing = await this.prisma.purchaseOrder.findFirst({
        where: { tenantId, documentId: fresh.data.appliedDocumentId },
        select: { id: true, documentId: true },
      });
      const result = {
        scan: fresh,
        purchaseOrderId: existing?.id ?? '',
        documentId: fresh.data.appliedDocumentId,
      };
      await this.idempotency.complete(
        claim,
        JSON.stringify({
          scan: fresh.toJSON(),
          purchaseOrderId: result.purchaseOrderId,
          documentId: result.documentId,
        } satisfies ApplyInvoiceScanStoredResult),
      );
      return result;
    }
    if (!fresh.canApply()) {
      await this.idempotency.release(claim);
      throw new UnprocessableEntityException(
        `Invoice scan cannot be applied from status ${fresh.data.status}`,
      );
    }

    const draft = fresh.data.normalizedDraft as unknown as NormalizedDraft | null;
    if (!draft) {
      await this.idempotency.release(claim);
      throw new UnprocessableEntityException('Invoice scan has no normalized draft');
    }

    if (!draft.supplier?.matchedPartnerId) {
      await this.idempotency.release(claim);
      throw new UnprocessableEntityException(
        'Supplier is not matched. Review the scan and match the supplier first.',
      );
    }

    const lines = (draft.lines ?? []).filter(
      (line) =>
        line.matchedProductId &&
        Number.isFinite(line.quantity ?? NaN) &&
        (line.quantity ?? 0) > 0 &&
        Number.isFinite(line.unitPrice ?? NaN) &&
        (line.unitPrice ?? 0) > 0,
    );
    if (lines.length === 0) {
      await this.idempotency.release(claim);
      throw new UnprocessableEntityException(
        'No lines with a matched product and a positive quantity/price. Review the scan first.',
      );
    }

    const productIds = [...new Set(lines.map((l) => l.matchedProductId as string))];
    const [products, supplierLinks] = await Promise.all([
      this.prisma.product.findMany({
        where: { tenantId, id: { in: productIds }, isActive: true, deletedAt: null },
        select: {
          id: true,
          primarySupplierId: true,
          name: true,
          baseUnit: true,
          purchaseUnit: true,
          conversionFactor: true,
        },
      }),
      this.prisma.productSupplier.findMany({
        where: {
          productId: { in: productIds },
          partnerId: draft.supplier.matchedPartnerId,
          isActive: true,
        },
        select: { productId: true },
      }),
    ]);
    const productById = new Map(products.map((p) => [p.id, p]));
    const linked = new Set(supplierLinks.map((l) => l.productId));
    const missingProducts = productIds.filter((id) => !productById.has(id));
    if (missingProducts.length > 0) {
      await this.idempotency.release(claim);
      throw new UnprocessableEntityException(
        `Matched product(s) not found or inactive: ${missingProducts.join(', ')}`,
      );
    }
    const notSupplied = productIds.filter((id) => {
      const product = productById.get(id);
      return !linked.has(id) && product?.primarySupplierId !== draft.supplier.matchedPartnerId;
    });
    if (notSupplied.length > 0) {
      const names = notSupplied.map((id) => productById.get(id)?.name ?? id).join(', ');
      await this.idempotency.release(claim);
      throw new UnprocessableEntityException(
        `Matched product(s) are not linked to the selected supplier: ${names}. Link them in the product supplier catalog before applying.`,
      );
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { baseCurrency: true, defaultWarehouseId: true },
    });
    const resolvedWarehouseId =
      warehouseId ??
      tenant?.defaultWarehouseId ??
      (
        await this.prisma.warehouse.findFirst({
          where: { tenantId, isActive: true },
          select: { id: true },
          orderBy: { createdAt: 'asc' },
        })
      )?.id;

    if (!resolvedWarehouseId) {
      await this.idempotency.release(claim);
      throw new UnprocessableEntityException('A warehouse is required to apply the invoice scan.');
    }

    const computedSubtotal = lines.reduce(
      (sum, line) => sum + (line.quantity ?? 0) * (line.unitPrice ?? 0),
      0,
    );
    const subtotal =
      draft.totals?.subtotal != null &&
      Number.isFinite(draft.totals.subtotal) &&
      draft.totals.subtotal > 0
        ? draft.totals.subtotal
        : computedSubtotal;
    const taxAmount =
      draft.totals?.taxAmount != null &&
      Number.isFinite(draft.totals.taxAmount) &&
      draft.totals.taxAmount >= 0
        ? draft.totals.taxAmount
        : 0;
    const computedTotal = subtotal + taxAmount;
    const total =
      draft.totals?.total != null && Number.isFinite(draft.totals.total) && draft.totals.total > 0
        ? draft.totals.total
        : computedTotal;
    const currencyRaw = (draft.invoice?.currency ?? tenant?.baseCurrency ?? 'VES').toUpperCase();
    const currency = /^[A-Z]{3}$/.test(currencyRaw)
      ? currencyRaw
      : (tenant?.baseCurrency ?? 'VES').toUpperCase();

    const issueDate =
      this.safeDate(draft.invoice?.issueDate) ?? new Date().toISOString().slice(0, 10);
    const expectedDate = this.safeDate(draft.invoice?.dueDate) ?? undefined;
    const exchangeRate =
      draft.invoice?.exchangeRate != null &&
      Number.isFinite(draft.invoice.exchangeRate) &&
      draft.invoice.exchangeRate > 0
        ? draft.invoice.exchangeRate
        : undefined;

    try {
      const order = await this.purchaseOrders.create({
        tenantId,
        createdById: userId,
        vendorId: draft.supplier.matchedPartnerId,
        subtotal,
        taxAmount,
        total,
        currency,
        status: 'draft',
        issueDate,
        expectedDate,
        manualRate: exchangeRate,
        rateReason: exchangeRate ? 'AI invoice scan (review required)' : undefined,
        supplierQuoteReference: draft.invoice?.invoiceNumber?.trim() || `invoice-scan:${scanId}`,
        supplierTaxIdValue: draft.supplier.taxId ?? undefined,
        supplierTaxIdCountry: draft.supplier.taxIdCountry ?? undefined,
        supplierTaxIdType: draft.supplier.taxIdType ?? undefined,
        supplierNotes: `AI invoice scan ${scanId}`,
        internalNotes: `AI invoice scan ${scanId}`,
        lines: lines.map((line) => {
          const product = productById.get(line.matchedProductId as string);
          const unitOfMeasure = product?.purchaseUnit || product?.baseUnit || undefined;
          const conversionFactor =
            unitOfMeasure && unitOfMeasure === product?.baseUnit
              ? 1
              : unitOfMeasure && unitOfMeasure === product?.purchaseUnit
                ? Number(product?.conversionFactor ?? 1)
                : undefined;
          return {
            productId: line.matchedProductId as string,
            warehouseId: resolvedWarehouseId,
            quantity: line.quantity as number,
            unitCost: line.unitPrice as number,
            taxRate: line.taxRate ?? 0,
            description: line.description ?? undefined,
            unitOfMeasure,
            conversionFactor,
            priceSource: 'MANUAL' as const,
            note: `AI invoice scan ${scanId}`,
          };
        }),
      });

      const documentId =
        (order as { documentId?: string }).documentId ??
        (
          await this.prisma.purchaseOrder.findFirst({
            where: { id: order.id, tenantId },
            select: { documentId: true },
          })
        )?.documentId;

      if (!documentId) {
        throw new UnprocessableEntityException('Purchase order was created without a document');
      }

      const updated = await this.scans.update(tenantId, scanId, {
        status: 'APPLIED',
        appliedDocumentId: documentId,
        error: null,
      });

      const result = { scan: updated, purchaseOrderId: order.id, documentId };
      await this.idempotency.complete(
        claim,
        JSON.stringify({
          scan: updated.toJSON(),
          purchaseOrderId: order.id,
          documentId,
        } satisfies ApplyInvoiceScanStoredResult),
      );
      return result;
    } catch (error) {
      // Release only when no result was persisted; keeps retries possible on transient failures.
      await this.idempotency.release(claim).catch(() => undefined);
      throw error;
    }
  }

  private safeDate(value: unknown): string | null {
    if (typeof value !== 'string' || !value.trim()) return null;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    // Guard against absurd AI years/dates.
    const year = parsed.getUTCFullYear();
    if (year < 2000 || year > 2100) return null;
    return parsed.toISOString().slice(0, 10);
  }
}
