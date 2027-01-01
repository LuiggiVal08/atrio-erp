import { roundCurrencyAmount } from '@/common/utils/currency';

export enum DocumentType {
  SALES_INVOICE = 'sales_invoice',
  PURCHASE_ORDER = 'purchase_order',
  PURCHASE_INVOICE = 'purchase_invoice',
  CREDIT_NOTE = 'credit_note',
  DEBIT_NOTE = 'debit_note',
  DELIVERY_ORDER = 'delivery_order',
  STOCK_TRANSFER = 'stock_transfer',
  CASH_MOVEMENT = 'cash_movement',
}

export enum DocumentStatus {
  DRAFT = 'draft',
  PENDING_APPROVAL = 'pending_approval',
  PENDING_FISCAL = 'pending_fiscal',
  APPROVED = 'approved',
  POSTED = 'posted',
  DELIVERED = 'delivered',
  PAID = 'paid',
  CANCELLED = 'cancelled',
  VOIDED = 'voided',
}

export enum CounterDocumentType {
  CREDIT_NOTE = 'credit_note',
  DEBIT_NOTE = 'debit_note',
}

export interface DocumentTaxInput {
  taxType: string;
  percentage: number;
  isWithholding?: boolean;
}

export interface DocumentLineData {
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  taxes?: DocumentTaxInput[];
  isIncludedInPrice?: boolean;
  discountRate?: number;
  productId?: string;
  warehouseId?: string;
  unitOfMeasure?: string;
  note?: string;
}

export function canonicalDocumentLineTaxRate(
  taxRate: number | undefined,
  taxes?: DocumentTaxInput[],
): number {
  if (taxes?.length) {
    const iva = taxes.find(
      (tax) =>
        !tax.isWithholding &&
        tax.taxType
          .toUpperCase()
          .replace(/[^A-Z]/g, '')
          .includes('IVA'),
    );
    if (iva) return Number(iva.percentage);
    const salesTax = taxes.find((tax) => !tax.isWithholding);
    if (salesTax) return Number(salesTax.percentage);
  }
  return taxRate ?? 0;
}

export interface CreateDocumentData {
  documentType: DocumentType;
  currency?: string;
  notes?: string;
  lines: DocumentLineData[];
}

export interface DocumentTotalAdjustments {
  surchargeTotal?: number;
  transactionTaxTotal?: number;
  roundingAdjustment?: number;
  advanceAppliedTotal?: number;
  receivableTotal?: number;
}

export interface Document {
  id: string;
  tenantId: string;
  documentType: DocumentType;
  status: DocumentStatus;
  documentNumber: string;
  originalDocumentId?: string | null;
  counterDocumentType?: CounterDocumentType | null;
  currency: string;
  exchangeRate?: number | null;
  subtotal: number;
  exemptTotal?: number;
  nonTaxableTotal?: number;
  taxTotal: number;
  discountTotal: number;
  surchargeTotal?: number;
  transactionTaxTotal?: number;
  roundingAdjustment?: number;
  grandTotal: number;
  notes?: string | null;
  rejectionReason?: string | null;
  createdById: string;
  approvedById?: string | null;
  approvedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
  lines?: DocumentLine[];
}

export interface DocumentLine {
  id: string;
  documentId: string;
  lineNumber: number;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  liability?: 'GRAVADO' | 'EXENTO' | 'NO_SUJETO';
  exemptBase?: number;
  nonTaxableBase?: number;
  taxAmount: number;
  isIncludedInPrice?: boolean;
  discountRate?: number | null;
  discountAmount: number;
  lineTotal: number;
  productId?: string | null;
  warehouseId?: string | null;
  unitOfMeasure?: string | null;
  note?: string | null;
  createdAt: Date;
}

export function calculateLineTotals(line: {
  quantity: number;
  unitPrice: number;
  taxRate: number;
  discountRate?: number;
  isIncludedInPrice?: boolean;
  liability?: 'GRAVADO' | 'EXENTO' | 'NO_SUJETO';
  currency?: string | null;
}): {
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  lineTotal: number;
  exemptBase: number;
  nonTaxableBase: number;
} {
  const rawSubtotal = line.quantity * line.unitPrice;
  const discountRate = line.discountRate || 0;
  const discountAmount = rawSubtotal * (discountRate / 100);
  const afterDiscount = rawSubtotal - discountAmount;
  const liability = line.liability ?? 'GRAVADO';
  const specialBase = liability === 'EXENTO' || liability === 'NO_SUJETO' ? afterDiscount : 0;
  const taxableBase = afterDiscount - specialBase;
  const taxFactor = line.taxRate / 100;
  const subtotal = line.isIncludedInPrice ? taxableBase / (1 + taxFactor) : taxableBase;
  const taxAmount = line.isIncludedInPrice ? taxableBase - subtotal : taxableBase * taxFactor;
  const lineTotal = line.isIncludedInPrice ? afterDiscount : subtotal + taxAmount + specialBase;
  const currency = line.currency ?? 'VES';
  return {
    subtotal: roundCurrencyAmount(subtotal, currency),
    taxAmount: roundCurrencyAmount(taxAmount, currency),
    discountAmount: roundCurrencyAmount(discountAmount, currency),
    lineTotal: roundCurrencyAmount(lineTotal, currency),
    exemptBase: roundCurrencyAmount(liability === 'EXENTO' ? specialBase : 0, currency),
    nonTaxableBase: roundCurrencyAmount(liability === 'NO_SUJETO' ? specialBase : 0, currency),
  };
}

export function calculateDocumentTotals(
  lines: Array<{
    subtotal: number;
    taxAmount: number;
    discountAmount: number;
    lineTotal: number;
    exemptBase?: number;
    nonTaxableBase?: number;
  }>,
  adjustments: DocumentTotalAdjustments = {},
): {
  subtotal: number;
  exemptTotal: number;
  nonTaxableTotal: number;
  taxTotal: number;
  discountTotal: number;
  surchargeTotal: number;
  transactionTaxTotal: number;
  advanceAppliedTotal: number;
  receivableTotal: number;
  roundingAdjustment: number;
  grandTotal: number;
} {
  let subtotal = 0;
  let exemptTotal = 0;
  let nonTaxableTotal = 0;
  let taxTotal = 0;
  let discountTotal = 0;
  let grandTotal = 0;
  for (const line of lines) {
    subtotal += line.subtotal;
    exemptTotal += line.exemptBase ?? 0;
    nonTaxableTotal += line.nonTaxableBase ?? 0;
    taxTotal += line.taxAmount;
    discountTotal += line.discountAmount;
    grandTotal += line.lineTotal;
  }
  const surchargeTotal = Math.round((adjustments.surchargeTotal ?? 0) * 100) / 100;
  const transactionTaxTotal = Math.round((adjustments.transactionTaxTotal ?? 0) * 100) / 100;
  const advanceAppliedTotal = Math.round((adjustments.advanceAppliedTotal ?? 0) * 100) / 100;
  const receivableTotal = Math.round((adjustments.receivableTotal ?? 0) * 100) / 100;
  const roundingAdjustment = Math.round((adjustments.roundingAdjustment ?? 0) * 100) / 100;
  return {
    subtotal: Math.round(subtotal * 100) / 100,
    exemptTotal: Math.round(exemptTotal * 100) / 100,
    nonTaxableTotal: Math.round(nonTaxableTotal * 100) / 100,
    taxTotal: Math.round(taxTotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    surchargeTotal,
    transactionTaxTotal,
    advanceAppliedTotal,
    receivableTotal,
    roundingAdjustment,
    grandTotal:
      Math.round((grandTotal + surchargeTotal + transactionTaxTotal + roundingAdjustment) * 100) /
      100,
  };
}
