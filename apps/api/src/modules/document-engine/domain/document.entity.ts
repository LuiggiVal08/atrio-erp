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
  APPROVED = 'approved',
  DELIVERED = 'delivered',
  PAID = 'paid',
  CANCELLED = 'cancelled',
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

export function canonicalDocumentLineTaxRate(taxRate: number | undefined, taxes?: DocumentTaxInput[]): number {
  if (taxes?.length) {
    const iva = taxes.find((tax) =>
      !tax.isWithholding && tax.taxType.toUpperCase().replace(/[^A-Z]/g, '').includes('IVA'));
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
}): { subtotal: number; taxAmount: number; discountAmount: number; lineTotal: number } {
  const rawSubtotal = line.quantity * line.unitPrice;
  const discountRate = line.discountRate || 0;
  const discountAmount = rawSubtotal * (discountRate / 100);
  const afterDiscount = rawSubtotal - discountAmount;
  const taxFactor = line.taxRate / 100;
  const subtotal = line.isIncludedInPrice ? afterDiscount / (1 + taxFactor) : afterDiscount;
  const taxAmount = line.isIncludedInPrice ? afterDiscount - subtotal : afterDiscount * taxFactor;
  const lineTotal = line.isIncludedInPrice ? afterDiscount : afterDiscount + taxAmount;
  return {
    subtotal: Math.round(subtotal * 100) / 100,
    taxAmount: Math.round(taxAmount * 100) / 100,
    discountAmount: Math.round(discountAmount * 100) / 100,
    lineTotal: Math.round(lineTotal * 100) / 100,
  };
}

export function calculateDocumentTotals(
  lines: Array<{ subtotal: number; taxAmount: number; discountAmount: number; lineTotal: number }>,
  adjustments: DocumentTotalAdjustments = {},
): {
  subtotal: number;
  taxTotal: number;
  discountTotal: number;
  surchargeTotal: number;
  transactionTaxTotal: number;
  roundingAdjustment: number;
  grandTotal: number;
} {
  let subtotal = 0;
  let taxTotal = 0;
  let discountTotal = 0;
  let grandTotal = 0;
  for (const line of lines) {
    subtotal += line.subtotal;
    taxTotal += line.taxAmount;
    discountTotal += line.discountAmount;
    grandTotal += line.lineTotal;
  }
  const surchargeTotal = Math.round((adjustments.surchargeTotal ?? 0) * 100) / 100;
  const transactionTaxTotal = Math.round((adjustments.transactionTaxTotal ?? 0) * 100) / 100;
  const roundingAdjustment = Math.round((adjustments.roundingAdjustment ?? 0) * 100) / 100;
  return {
    subtotal: Math.round(subtotal * 100) / 100,
    taxTotal: Math.round(taxTotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    surchargeTotal,
    transactionTaxTotal,
    roundingAdjustment,
    grandTotal: Math.round((grandTotal + surchargeTotal + transactionTaxTotal + roundingAdjustment) * 100) / 100,
  };
}
