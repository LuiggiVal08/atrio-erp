import type { Prisma } from '@prisma/client';

import {
  PurchaseInvoice,
  PurchaseInvoiceLineData,
  PurchaseInvoiceMatchStatus,
  PurchaseInvoiceStatus,
} from './purchase-invoice.entity';
import { PurchaseOrder } from './purchase-order.entity';
import { PurchaseReturn } from './purchase-return.entity';

export interface ReceiptContext {
  tenantId: string;
  userId: string;
}
export interface ReceiptLine {
  lineId: string;
  quantity: number;
  productId?: string;
  warehouseId?: string;
  damagedQuantity?: number;
  unitCost?: number;
  lotNumber?: string;
  serialNumber?: string;
  expirationDate?: string;
}
export interface ReceiptGuide {
  type: string;
  number: string;
  country?: string | null;
  issuedAt?: string | null;
  note?: string | null;
}
export interface ReceiptRequest {
  operationId: string;
  lines?: ReceiptLine[];
  complete?: boolean;
  dispatchGuide?: ReceiptGuide;
}
export interface ReceiptEventLine {
  lineId: string;
  productId: string;
  warehouseId: string;
  quantity: number;
  damagedQuantity: number;
  unitCost: number;
  netQuantity: number;
  lotNumber: string;
  serialNumber: string | null;
  expirationDate: string | null;
}

export interface ReceiptEvent {
  eventType: 'document.received';
  tenantId: string;
  documentId: string;
  documentType: 'purchase_order';
  timestamp: string;
  triggeredBy: string;
  metadata: {
    operationId: string;
    lines: ReceiptEventLine[];
    dispatchGuide?: ReceiptGuide;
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
  damagedQuantity: number;
  unitOfMeasure?: string | null;
  taxRate?: number;
  taxAmount?: number;
  lineTotal?: number;
  conversionFactor: number;
  priceSource?: 'LIST' | 'MANUAL' | null;
  priceListRevisionId?: string | null;
  discountRate?: number | null;
  discountAmount?: number;
  note?: string | null;
  taxes?: OrderLineTaxInfo[];
}

export interface CreatePurchaseInvoiceLineTaxData {
  taxType: string;
  baseImponible: number;
  percentage: number;
  amount: number;
  isWithholding: boolean;
  isCreditFiscal: boolean;
}

export interface CreatePurchaseInvoiceLineData {
  documentLineId: string;
  purchaseOrderLineId: string | null;
  lineNumber: number;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  discountRate?: number | null;
  discountAmount: number;
  lineTotal: number;
  matchedQuantity?: number | null;
  productId?: string | null;
  warehouseId?: string | null;
  unitOfMeasure?: string | null;
  note?: string | null;
  taxes?: CreatePurchaseInvoiceLineTaxData[];
}

export interface CreatePurchaseInvoiceData {
  tenantId: string;
  documentId: string;
  purchaseOrderId: string;
  vendorId: string;
  status: PurchaseInvoiceStatus;
  invoiceNumber: string;
  controlNumber?: string | null;
  issueDate: string;
  dueDate?: string | null;
  currency: string;
  exchangeRate: Prisma.Decimal;
  baseCurrency: string;
  supplierAcceptedCurrency?: boolean;
  supplierCurrencyAcceptedAt?: Date | null;
  supplierCurrencyAcceptedByUserId?: string | null;
  baseTotal: number;
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  withholdingAmount: number;
  creditFiscalAmount: number;
  total: number;
  supplierTaxIdValue?: string | null;
  supplierTaxIdCountry?: string | null;
  supplierTaxIdType?: string | null;
  supplierFiscalCondition?: string | null;
  paymentTerms?: string | null;
  matchStatus: PurchaseInvoiceMatchStatus | null;
  matchDetails: Prisma.InputJsonValue;
  notes?: string | null;
  createdById?: string | null;
  updatedById?: string | null;
  lines: CreatePurchaseInvoiceLineData[];
  tx?: Prisma.TransactionClient;
}

export interface OutboxEventData {
  tenantId: string;
  dedupeKey: string;
  eventType: string;
  aggregateId: string;
  payload: Prisma.InputJsonValue;
}

export const PURCHASING_REPOSITORY = 'PurchasingRepository';

export interface IPurchasingRepository {
  createOrder(data: {
    tenantId: string;
    documentId: string;
    vendorId: string;
    status?: string;
    subtotal: number;
    taxAmount: number;
    total: number;
    currency: string;
    notes?: string;
    expectedDate?: string;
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
    createdById?: string;
    updatedById?: string;
    exchangeRate?: Prisma.Decimal;
    officialRate?: Prisma.Decimal | null;
    rateVariancePct?: Prisma.Decimal | null;
    rateSource?: string;
    rateFrozenAt?: Date | null;
    rateReason?: string | null;
    tx?: Prisma.TransactionClient;
  }): Promise<PurchaseOrder>;
  findOrdersByTenant(tenantId: string): Promise<PurchaseOrder[]>;
  findOrderById(id: string, tenantId?: string): Promise<PurchaseOrder | null>;
  findVendorDeliveryDays(tenantId: string, vendorId: string): Promise<number | null>;
  updateOrderStatus(
    id: string,
    status: string,
    updatedById?: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PurchaseOrder>;
  updateOrder(
    id: string,
    data: Partial<{
      vendorId: string;
      subtotal: number;
      taxAmount: number;
      total: number;
      currency: string;
      notes: string | null;
      status: string;
      receivedAt: Date | null;
      expectedDate: Date | null;
      updatedById: string;
      supplierTaxIdValue: string | null;
      supplierTaxIdCountry: string | null;
      supplierTaxIdType: string | null;
      supplierFiscalCondition: string | null;
      paymentTerms: string | null;
      issueDate: Date | null;
      supplierQuoteReference: string | null;
      baseCurrency: string;
      baseTotal: number;
      globalDiscountRate: number;
      globalDiscountAmount: number;
      withholdingAmount: number;
      supplierNotes: string | null;
      internalNotes: string | null;
    }>,
    tx?: Prisma.TransactionClient,
  ): Promise<PurchaseOrder>;
  deleteOrder(id: string, tenantId?: string): Promise<void>;
  createReturn(data: {
    tenantId: string;
    purchaseOrderId: string;
    reason: string;
    subtotal: number;
    taxAmount: number;
    total: number;
    reasonCode?: string;
    resolution?: string;
    supplierCreditNo?: string;
    warehouseId?: string;
    userId?: string;
    lines?: unknown[];
    createdById?: string;
    updatedById?: string;
    tx?: Prisma.TransactionClient;
  }): Promise<PurchaseReturn>;
  findReturnsByOrder(purchaseOrderId: string): Promise<PurchaseReturn[]>;
  findReturnsByTenant(tenantId: string): Promise<PurchaseReturn[]>;
  findReturnById(id: string, tenantId?: string): Promise<PurchaseReturn | null>;
  updateReturnStatus(id: string, status: string): Promise<PurchaseReturn>;
  deleteReturn(id: string, tenantId?: string): Promise<void>;
  findOrderLines(
    orderId: string,
    tenantId?: string,
    tx?: Prisma.TransactionClient,
  ): Promise<OrderLineInfo[]>;
  updateLineReceivedQuantity(lineId: string, quantity: number): Promise<void>;
  receiveOrder(
    id: string,
    request: ReceiptRequest,
    context: ReceiptContext,
  ): Promise<{ order: PurchaseOrder; event: ReceiptEvent }>;
  transitionOrderStatus(
    id: string,
    tenantId: string,
    expectedStatus: string,
    status: string,
  ): Promise<PurchaseOrder | null>;
  transitionReturnStatus(
    id: string,
    tenantId: string,
    expectedStatus: string,
    status: string,
  ): Promise<PurchaseReturn | null>;
  validateReturnLines(
    tenantId: string,
    purchaseOrderId: string,
    lines: Array<{
      purchaseOrderLineId: string;
      productId?: string;
      warehouseId?: string;
      quantity: number;
    }>,
    excludeReturnId?: string,
  ): Promise<void>;
  validateOrderLines(
    tenantId: string,
    vendorId: string,
    lines: Array<{
      productId: string;
      warehouseId: string;
      quantity: number;
      unitOfMeasure?: string;
      conversionFactor?: number;
      priceSource?: 'LIST' | 'MANUAL';
      priceListRevisionId?: string;
    }>,
  ): Promise<void>;
  createInvoice(data: CreatePurchaseInvoiceData): Promise<PurchaseInvoice>;
  findInvoicesByTenant(tenantId: string): Promise<PurchaseInvoice[]>;
  findInvoiceById(id: string, tx?: Prisma.TransactionClient): Promise<PurchaseInvoice | null>;
  findInvoiceLines(
    invoiceId: string,
    tenantId?: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PurchaseInvoiceLineData[]>;
  findInvoiceQuantitiesByOrderLines(
    tenantId: string,
    lineIds: string[],
    tx?: Prisma.TransactionClient,
    excludeInvoiceId?: string,
  ): Promise<Map<string, number>>;
  updateInvoice(
    id: string,
    data: Partial<{
      status: PurchaseInvoiceStatus;
      paidAmount: number;
      creditedAmount: number;
      matchStatus: PurchaseInvoiceMatchStatus | null;
      matchDetails: Prisma.InputJsonValue;
      notes: string | null;
      approvedAt: Date | null;
      paidAt: Date | null;
      closedAt: Date | null;
      updatedById: string | null;
    }>,
    tx?: Prisma.TransactionClient,
  ): Promise<PurchaseInvoice>;
  transitionInvoiceStatus(
    id: string,
    tenantId: string,
    expectedStatus: PurchaseInvoiceStatus,
    status: PurchaseInvoiceStatus,
    data?: Partial<{
      paidAmount: number;
      creditedAmount: number;
      matchStatus: PurchaseInvoiceMatchStatus | null;
      matchDetails: Prisma.InputJsonValue;
      approvedAt: Date | null;
      paidAt: Date | null;
      closedAt: Date | null;
      updatedById: string | null;
    }>,
    tx?: Prisma.TransactionClient,
  ): Promise<PurchaseInvoice | null>;
  markOrderInvoiced(
    id: string,
    tenantId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PurchaseOrder | null>;
  markOrderClosed(
    id: string,
    tenantId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PurchaseOrder | null>;
  hasOpenInvoicesForOrder(
    tenantId: string,
    purchaseOrderId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean>;
  hasOpenReturnsForOrder(
    tenantId: string,
    purchaseOrderId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean>;
  appendOutboxEvent(event: OutboxEventData, tx?: Prisma.TransactionClient): Promise<void>;
}
