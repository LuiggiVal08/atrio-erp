import { normalizeCurrency, roundCurrencyAmount } from '@/common/utils/currency';

import {
  DocumentType,
  canonicalDocumentLineTaxRate,
  calculateLineTotals,
  calculateDocumentTotals,
} from '../domain/document.entity';
import { DocumentRepository } from '../domain/document.repository.interface';

export interface CreateDocumentInput {
  documentType: DocumentType;
  currency?: string;
  notes?: string;
  surchargeTotal?: number;
  transactionTaxTotal?: number;
  roundingAdjustment?: number;
  lines: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    taxRate: number;
    taxCode?: string | null;
    taxLocalCode?: string | null;
    liability?: 'GRAVADO' | 'EXENTO' | 'NO_SUJETO';
    taxes?: Array<{ taxType: string; percentage: number; isWithholding?: boolean }>;
    isIncludedInPrice?: boolean;
    discountRate?: number;
    productId?: string;
    warehouseId?: string;
    unitOfMeasure?: string;
    note?: string;
  }>;
}

export interface CreateDocumentContext {
  tenantId: string;
  userId: string;
}

const DOCUMENT_TYPE_PREFIXES: Record<string, string> = {
  sales_invoice: 'INV',
  purchase_order: 'PO',
  purchase_invoice: 'PINV',
  credit_note: 'CN',
  debit_note: 'DN',
  delivery_order: 'DO',
  stock_transfer: 'ST',
  cash_movement: 'CM',
};

export class CreateDocumentUseCase {
  constructor(private readonly documentRepository: DocumentRepository) {}

  private async generateDocumentNumber(
    documentType: DocumentType,
    tenantId: string,
  ): Promise<string> {
    const prefix = DOCUMENT_TYPE_PREFIXES[documentType] || 'DOC';
    const date = new Date();
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    const seq = String(await this.documentRepository.getNextSequence(prefix, tenantId)).padStart(
      6,
      '0',
    );
    return `${prefix}-${y}${m}${d}-${seq}`;
  }

  async execute(dto: CreateDocumentInput, ctx: CreateDocumentContext) {
    const lineCalculations = dto.lines.map((line, index) => {
      const taxRate = canonicalDocumentLineTaxRate(line.taxRate, line.taxes);
      const totals = calculateLineTotals({
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        taxRate,
        discountRate: line.discountRate,
        isIncludedInPrice: line.isIncludedInPrice,
        liability: line.liability,
        currency: dto.currency,
      });
      return {
        lineNumber: index + 1,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        taxRate,
        taxCode: line.taxCode ?? null,
        taxLocalCode: line.taxLocalCode ?? null,
        liability: line.liability ?? 'GRAVADO',
        isIncludedInPrice: line.isIncludedInPrice ?? false,
        taxAmount: totals.taxAmount,
        discountRate: line.discountRate ?? null,
        discountAmount: totals.discountAmount,
        lineTotal: totals.lineTotal,
        subtotal: totals.subtotal,
        productId: line.productId ?? null,
        warehouseId: line.warehouseId ?? null,
        unitOfMeasure: line.unitOfMeasure ?? null,
        note: line.note ?? null,
      };
    });

    const totals = calculateDocumentTotals(lineCalculations, {
      surchargeTotal: dto.surchargeTotal,
      transactionTaxTotal: dto.transactionTaxTotal,
      roundingAdjustment: dto.roundingAdjustment,
    });
    const documentNumber = await this.generateDocumentNumber(dto.documentType, ctx.tenantId);

    const currency = normalizeCurrency(dto.currency);
    const withholdingLines = dto.lines.flatMap((line, index) => {
      const baseAmount = lineCalculations[index].subtotal;
      return (line.taxes ?? [])
        .filter((tax) => tax.isWithholding)
        .map((tax) => ({
          taxType: tax.taxType,
          taxRate: tax.percentage,
          baseAmount: roundCurrencyAmount(baseAmount, currency),
          amount: roundCurrencyAmount((baseAmount * tax.percentage) / 100, currency),
          currency,
        }));
    });

    const linesForDb = lineCalculations.map(({ subtotal: _s, ...rest }) => rest);

    return this.documentRepository.create({
      tenantId: ctx.tenantId,
      documentType: dto.documentType,
      documentNumber,
      currency,
      subtotal: totals.subtotal,
      exemptTotal: totals.exemptTotal,
      nonTaxableTotal: totals.nonTaxableTotal,
      taxTotal: totals.taxTotal,
      discountTotal: totals.discountTotal,
      surchargeTotal: totals.surchargeTotal,
      transactionTaxTotal: totals.transactionTaxTotal,
      roundingAdjustment: totals.roundingAdjustment,
      grandTotal: totals.grandTotal,
      notes: dto.notes ?? null,
      createdById: ctx.userId,
      lines: linesForDb,
      withholdingLines,
    });
  }
}
