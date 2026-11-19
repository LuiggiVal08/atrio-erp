import type { Prisma } from '@prisma/client';
import { PurchaseOrder } from './purchase-order.entity';
import { PurchaseReturn } from './purchase-return.entity';

export interface ReceiptContext { tenantId: string; userId: string }
export interface ReceiptLine {
  lineId: string; quantity: number; productId?: string; warehouseId?: string;
  damagedQuantity?: number; unitCost?: number;
}
export interface ReceiptRequest { operationId: string; lines?: ReceiptLine[]; complete?: boolean }
export interface ReceiptEvent {
  eventType: 'document.received'; tenantId: string; documentId: string;
  documentType: 'purchase_order'; timestamp: string; triggeredBy: string;
  metadata: {
    operationId: string;
    lines: Array<Required<ReceiptLine> & { netQuantity: number; unitCost: number }>;
  };
}

export interface OrderLineTaxInfo {
  taxType: string;
  baseImponible: number;
  percentage: number;
  amount: number;
  isWithholding: boolean;
}

export interface OrderLineInfo {
  lineId: string;
  description?: string;
  unitPrice?: number;
  productId: string | null;
  warehouseId: string | null;
  quantity: number;
  receivedQuantity: number | null;
  unitOfMeasure?: string | null;
  note?: string | null;
  taxes?: OrderLineTaxInfo[];
}

export const PURCHASING_REPOSITORY = 'PurchasingRepository';

export interface IPurchasingRepository {
  createOrder(data: {
    tenantId: string; documentId: string; vendorId: string;
    status?: string; subtotal: number; taxAmount: number; total: number; currency: string; notes?: string; expectedDate?: string;
    supplierTaxIdValue?: string; supplierTaxIdCountry?: string; supplierTaxIdType?: string;
    supplierFiscalCondition?: string; paymentTerms?: string; issueDate?: string; supplierQuoteReference?: string;
    baseCurrency?: string; baseTotal?: number; globalDiscountRate?: number; globalDiscountAmount?: number;
    withholdingAmount?: number; supplierNotes?: string; internalNotes?: string;
    createdById?: string; updatedById?: string;
    exchangeRate?: Prisma.Decimal; officialRate?: Prisma.Decimal | null;
    rateVariancePct?: Prisma.Decimal | null; rateSource?: string;
    rateFrozenAt?: Date | null; rateReason?: string | null;
    tx?: Prisma.TransactionClient;
  }): Promise<PurchaseOrder>;
  findOrdersByTenant(tenantId: string): Promise<PurchaseOrder[]>;
  findOrderById(id: string): Promise<PurchaseOrder | null>;
  findVendorDeliveryDays(tenantId: string, vendorId: string): Promise<number | null>;
  updateOrderStatus(id: string, status: string, updatedById?: string, tx?: Prisma.TransactionClient): Promise<PurchaseOrder>;
  updateOrder(id: string, data: Partial<{ vendorId: string; subtotal: number; taxAmount: number; total: number; currency: string; notes: string | null; status: string; receivedAt: Date | null; expectedDate: Date | null; updatedById: string; supplierTaxIdValue: string | null; supplierTaxIdCountry: string | null; supplierTaxIdType: string | null; supplierFiscalCondition: string | null; paymentTerms: string | null; issueDate: Date | null; supplierQuoteReference: string | null; baseCurrency: string; baseTotal: number; globalDiscountRate: number; globalDiscountAmount: number; withholdingAmount: number; supplierNotes: string | null; internalNotes: string | null }>, tx?: Prisma.TransactionClient): Promise<PurchaseOrder>;
  deleteOrder(id: string): Promise<void>;
  createReturn(data: {
    tenantId: string; purchaseOrderId: string; reason: string; subtotal: number; taxAmount: number; total: number;
    reasonCode?: string; resolution?: string; supplierCreditNo?: string; warehouseId?: string; userId?: string; lines?: unknown[];
    createdById?: string; updatedById?: string;
    tx?: Prisma.TransactionClient;
  }): Promise<PurchaseReturn>;
  findReturnsByOrder(purchaseOrderId: string): Promise<PurchaseReturn[]>;
  findReturnsByTenant(tenantId: string): Promise<PurchaseReturn[]>;
  findReturnById(id: string): Promise<PurchaseReturn | null>;
  updateReturnStatus(id: string, status: string): Promise<PurchaseReturn>;
  deleteReturn(id: string): Promise<void>;
  findOrderLines(orderId: string, tenantId?: string): Promise<OrderLineInfo[]>;
  updateLineReceivedQuantity(lineId: string, quantity: number): Promise<void>;
  receiveOrder(id: string, request: ReceiptRequest, context: ReceiptContext): Promise<{ order: PurchaseOrder; event: ReceiptEvent }>;
  transitionOrderStatus(id: string, tenantId: string, expectedStatus: string, status: string): Promise<PurchaseOrder | null>;
  transitionReturnStatus(id: string, tenantId: string, expectedStatus: string, status: string): Promise<PurchaseReturn | null>;
  validateReturnLines(tenantId: string, lines: Array<{ productId: string; warehouseId: string; quantity: number }>): Promise<void>;
  validateOrderLines(tenantId: string, vendorId: string, lines: Array<{ productId: string; warehouseId: string; quantity: number }>): Promise<void>;
}
