export type PurchaseInvoiceStatus =
  | 'draft'
  | 'pending'
  | 'matched'
  | 'partially_paid'
  | 'paid'
  | 'closed'
  | 'cancelled';

export type PurchaseInvoiceMatchStatus = 'matched' | 'blocked';

export interface PurchaseInvoiceTaxData {
  taxType: string;
  baseImponible: number;
  percentage: number;
  amount: number;
  isWithholding: boolean;
  isCreditFiscal: boolean;
}

export interface PurchaseInvoiceLineData {
  id?: string;
  tenantId?: string;
  invoiceId?: string;
  documentLineId: string;
  purchaseOrderLineId: string | null;
  lineNumber: number;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  discountRate: number | null;
  discountAmount: number;
  lineTotal: number;
  matchedQuantity: number | null;
  productId: string | null;
  warehouseId: string | null;
  unitOfMeasure: string | null;
  note: string | null;
  taxes?: PurchaseInvoiceTaxData[];
}

export class PurchaseInvoice {
  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly documentId: string,
    public readonly purchaseOrderId: string,
    public readonly vendorId: string,
    public readonly status: PurchaseInvoiceStatus,
    public readonly invoiceNumber: string,
    public readonly controlNumber: string | null,
    public readonly issueDate: Date,
    public readonly dueDate: Date | null,
    public readonly currency: string,
    public readonly exchangeRate: number,
    public readonly baseCurrency: string,
    public readonly subtotal: number,
    public readonly taxAmount: number,
    public readonly discountAmount: number,
    public readonly withholdingAmount: number,
    public readonly creditFiscalAmount: number,
    public readonly total: number,
    public readonly paidAmount: number,
    public readonly creditedAmount: number,
    public readonly supplierTaxIdValue: string | null,
    public readonly supplierTaxIdCountry: string | null,
    public readonly supplierTaxIdType: string | null,
    public readonly supplierFiscalCondition: string | null,
    public readonly paymentTerms: string | null,
    public readonly matchStatus: PurchaseInvoiceMatchStatus | null,
    public readonly matchDetails: unknown,
    public readonly notes: string | null,
    public readonly approvedAt: Date | null,
    public readonly paidAt: Date | null,
    public readonly closedAt: Date | null,
    public readonly createdById: string | null,
    public readonly updatedById: string | null,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    public readonly deletedAt: Date | null = null,
    public readonly lines: PurchaseInvoiceLineData[] = [],
    public readonly supplierAcceptedCurrency: boolean = false,
    public readonly supplierCurrencyAcceptedAt: Date | null = null,
    public readonly supplierCurrencyAcceptedByUserId: string | null = null,
  ) {}

  get balance(): number {
    return (
      Math.round((this.total - this.paidAmount - this.creditedAmount + Number.EPSILON) * 100) / 100
    );
  }
}
