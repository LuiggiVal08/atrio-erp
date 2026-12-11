import {
  Document,
  DocumentLine,
  CreateDocumentData,
  DocumentStatus,
  DocumentType,
} from './document.entity';

export interface DocumentFilters {
  status?: DocumentStatus;
  documentType?: DocumentType;
  dateFrom?: Date;
  dateTo?: Date;
  page?: number;
  limit?: number;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

export interface DocumentRepository {
  create(data: {
    tenantId: string;
    documentType: DocumentType;
    documentNumber: string;
    currency: string;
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
    createdById: string;
    lines: Array<{
      lineNumber: number;
      description: string;
      quantity: number;
      unitPrice: number;
      taxRate: number;
      taxCode?: string | null;
      taxLocalCode?: string | null;
      liability?: 'GRAVADO' | 'EXENTO' | 'NO_SUJETO';
      exemptBase?: number;
      nonTaxableBase?: number;
      isIncludedInPrice?: boolean;
      taxAmount: number;
      discountRate?: number | null;
      discountAmount: number;
      lineTotal: number;
      productId?: string | null;
      warehouseId?: string | null;
      unitOfMeasure?: string | null;
      note?: string | null;
    }>;
    withholdingLines?: Array<{
      taxType: string;
      taxRate: number;
      baseAmount: number;
      amount: number;
      currency?: string;
    }>;
  }): Promise<Document>;

  findById(id: string, tenantId: string): Promise<Document | null>;

  findByIdWithLines(
    id: string,
    tenantId: string,
  ): Promise<{
    document: Document;
    lines: DocumentLine[];
  } | null>;

  findAll(tenantId: string, filters: DocumentFilters): Promise<PaginatedResult<Document>>;

  updateStatus(
    id: string,
    tenantId: string,
    status: DocumentStatus,
    extra?: {
      approvedById?: string;
      approvedAt?: Date;
      rejectionReason?: string;
      expectedPreviousStatus?: DocumentStatus;
    },
  ): Promise<Document>;

  updateCounterDocument(
    id: string,
    tenantId: string,
    originalDocumentId: string,
    counterDocumentType: string,
  ): Promise<Document>;

  softDelete(id: string, tenantId: string): Promise<Document>;

  getNextSequence(prefix: string, tenantId: string): Promise<number>;
}
