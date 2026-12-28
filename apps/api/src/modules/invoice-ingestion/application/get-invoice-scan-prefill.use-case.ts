import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import {
  INVOICE_SCANS_REPOSITORY,
  InvoiceScanRepository,
} from '../domain/invoice-scan.repository.interface';
import { NormalizedDraft } from './invoice-normalization.service';

/**
 * Read-only prefill suggestion for the purchasing UI, built from a stored
 * `normalizedDraft`. Never calls the AI provider and never mutates the scan:
 * applying remains an explicit, separate operation (`ApplyInvoiceScanUseCase`).
 *
 * Unlike APPLY, a prefill does not require a matched supplier or matched
 * product lines: it is a suggestion the user reviews and completes.
 */
export interface InvoiceScanPrefillScanDto {
  id: string;
  status: string;
  sourceType: string;
  confidence: number | null;
  appliedDocumentId: string | null;
}

export interface InvoiceScanPrefillSupplierDto {
  name: string | null;
  taxId: string | null;
  taxIdType: string | null;
  country: string | null;
  matchedPartnerId: string | null;
  matchScore: number;
}

export interface InvoiceScanPrefillInvoiceDto {
  invoiceNumber: string | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string | null;
  exchangeRate: number | null;
  paymentTerms?: string;
}

export interface InvoiceScanPrefillPurchaseOrderLineDto {
  productId?: string;
  description?: string;
  quantity?: number;
  unitCost?: number;
  unitOfMeasure?: string;
  taxRate: number;
  discountRate: number;
  conversionFactor: number;
  priceSource: 'MANUAL';
}

export interface InvoiceScanPrefillPurchaseOrderDto {
  vendorId?: string;
  subtotal: number | null;
  taxAmount: number | null;
  total: number | null;
  currency: string;
  issueDate?: string;
  supplierQuoteReference: string;
  supplierTaxIdValue?: string;
  supplierTaxIdType?: string;
  supplierTaxIdCountry?: string;
  supplierNotes: string;
  lines: InvoiceScanPrefillPurchaseOrderLineDto[];
}

export interface InvoiceScanPrefillPurchaseInvoiceLineDto {
  description: string | null;
  quantity: number | null;
  unitPrice: number | null;
  lineTotal: number | null;
  taxRate: number;
  discountRate: number;
  productId: string | null;
  sku?: string;
}

export interface InvoiceScanPrefillPurchaseInvoiceDto {
  invoiceNumber: string | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string | null;
  exchangeRate: number | null;
  subtotal: number | null;
  taxAmount: number | null;
  total: number | null;
  discountAmount: number;
  requiresPurchaseOrder: true;
  lines: InvoiceScanPrefillPurchaseInvoiceLineDto[];
}

export interface InvoiceScanPrefillResult {
  scan: InvoiceScanPrefillScanDto;
  supplier: InvoiceScanPrefillSupplierDto;
  invoice: InvoiceScanPrefillInvoiceDto;
  purchaseOrder: InvoiceScanPrefillPurchaseOrderDto;
  purchaseInvoice: InvoiceScanPrefillPurchaseInvoiceDto;
  warnings: string[];
  canApply: boolean;
}

@Injectable()
export class GetInvoiceScanPrefillUseCase {
  constructor(
    @Inject(INVOICE_SCANS_REPOSITORY)
    private readonly scans: InvoiceScanRepository,
  ) {}

  async execute(tenantId: string, scanId: string): Promise<InvoiceScanPrefillResult> {
    const scan = await this.scans.findById(tenantId, scanId);
    if (!scan) {
      throw new NotFoundException('Invoice scan not found');
    }

    const draft = scan.data.normalizedDraft as unknown as NormalizedDraft | null;
    const status = scan.data.status;
    const hasDraft = !!draft && typeof draft === 'object';
    const ready = status === 'READY_FOR_REVIEW' || status === 'APPLIED';
    if (!ready || !hasDraft) {
      throw new ConflictException(
        `Invoice scan ${scanId} is not ready for prefill (status=${status})`,
      );
    }

    const safeDraft = draft as NormalizedDraft;
    const rawInvoice = this.asRecord(safeDraft.invoice);
    const supplier = safeDraft.supplier ?? ({} as NormalizedDraft['supplier']);
    const lines = Array.isArray(safeDraft.lines) ? safeDraft.lines : [];

    const usable = lines.filter((line) => this.isUsableLine(line));
    const computedSubtotal = usable.reduce(
      (sum, line) => sum + (line.quantity ?? 0) * (line.unitPrice ?? 0),
      0,
    );
    const subtotal = this.validMoney(safeDraft.totals?.subtotal, 0) ?? computedSubtotal;
    const taxAmount = this.validMoney(safeDraft.totals?.taxAmount, 0) ?? 0;
    const total = this.validMoney(safeDraft.totals?.total, 0) ?? subtotal + taxAmount;
    const discountAmount = this.validMoney(safeDraft.totals?.discountAmount, 0) ?? 0;

    const currencyRaw = (safeDraft.invoice?.currency ?? '').toUpperCase();
    const currency = /^[A-Z]{3}$/.test(currencyRaw) ? currencyRaw : 'VES';
    const issueDate = this.safeDate(safeDraft.invoice?.issueDate) ?? undefined;
    const dueDate = this.safeDate(safeDraft.invoice?.dueDate);
    const exchangeRate =
      safeDraft.invoice?.exchangeRate != null &&
      Number.isFinite(safeDraft.invoice.exchangeRate) &&
      safeDraft.invoice.exchangeRate > 0
        ? safeDraft.invoice.exchangeRate
        : null;
    const paymentTerms = this.str(rawInvoice.paymentTerms) ?? undefined;

    return {
      scan: {
        id: scan.data.id,
        status,
        sourceType: scan.data.sourceType,
        confidence: scan.data.confidence,
        appliedDocumentId: scan.data.appliedDocumentId,
      },
      supplier: {
        name: supplier.name ?? null,
        taxId: supplier.taxId ?? null,
        taxIdType: supplier.taxIdType ?? null,
        country: supplier.taxIdCountry ?? null,
        matchedPartnerId: supplier.matchedPartnerId ?? null,
        matchScore: supplier.matchScore ?? 0,
      },
      invoice: {
        invoiceNumber: safeDraft.invoice?.invoiceNumber ?? null,
        issueDate: this.safeDate(safeDraft.invoice?.issueDate),
        dueDate,
        currency: safeDraft.invoice?.currency ?? null,
        exchangeRate,
        paymentTerms,
      },
      purchaseOrder: {
        vendorId: supplier.matchedPartnerId ?? undefined,
        subtotal,
        taxAmount,
        total,
        currency,
        issueDate,
        supplierQuoteReference:
          safeDraft.invoice?.invoiceNumber?.trim() || `invoice-scan:${scanId}`,
        supplierTaxIdValue: supplier.taxId ?? undefined,
        supplierTaxIdType: supplier.taxIdType ?? undefined,
        supplierTaxIdCountry: supplier.taxIdCountry ?? undefined,
        supplierNotes: `AI invoice scan ${scanId}`,
        lines: usable.map((line) => ({
          productId: line.matchedProductId ?? undefined,
          description: line.description ?? undefined,
          quantity: line.quantity ?? undefined,
          unitCost: line.unitPrice ?? undefined,
          unitOfMeasure: this.str(this.asRecord(line).unitOfMeasure) ?? undefined,
          taxRate: line.taxRate ?? 0,
          discountRate: this.num(this.asRecord(line).discountRate) ?? 0,
          conversionFactor: 1,
          priceSource: 'MANUAL' as const,
        })),
      },
      purchaseInvoice: {
        invoiceNumber: safeDraft.invoice?.invoiceNumber ?? null,
        issueDate: this.safeDate(safeDraft.invoice?.issueDate),
        dueDate,
        currency: safeDraft.invoice?.currency ?? null,
        exchangeRate,
        subtotal,
        taxAmount,
        total,
        discountAmount,
        requiresPurchaseOrder: true,
        lines: usable.map((line) => ({
          description: line.description ?? null,
          quantity: line.quantity ?? null,
          unitPrice: line.unitPrice ?? null,
          lineTotal: line.lineTotal ?? null,
          taxRate: line.taxRate ?? 0,
          discountRate: this.num(this.asRecord(line).discountRate) ?? 0,
          productId: line.matchedProductId ?? null,
          sku: this.str(this.asRecord(line).sku) ?? undefined,
        })),
      },
      warnings: Array.isArray(safeDraft.warnings) ? safeDraft.warnings : [],
      canApply: scan.canApply(),
    };
  }

  /**
   * A line is suggested when it carries any usable content: a description,
   * or a positive quantity together with a positive price. Fully empty
   * extraction artifacts are dropped.
   */
  private isUsableLine(line: NormalizedDraft['lines'][number]): boolean {
    const hasDescription = typeof line.description === 'string' && line.description.trim() !== '';
    const hasAmounts =
      Number.isFinite(line.quantity ?? NaN) &&
      (line.quantity ?? 0) > 0 &&
      Number.isFinite(line.unitPrice ?? NaN) &&
      (line.unitPrice ?? 0) > 0;
    return hasDescription || hasAmounts;
  }

  private validMoney(value: number | null | undefined, min: number): number | null {
    if (value == null || !Number.isFinite(value) || value < min) return null;
    return value;
  }

  private asRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  }

  private str(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
  }

  private num(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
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
