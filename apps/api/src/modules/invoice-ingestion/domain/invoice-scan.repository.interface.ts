import { InvoiceScan, InvoiceScanSourceType, InvoiceScanStatus } from './invoice-scan.entity';

export const INVOICE_SCANS_REPOSITORY = 'INVOICE_SCANS_REPOSITORY';

export interface CreateInvoiceScanInput {
  tenantId: string;
  fileId: string;
  createdById: string;
  dedupeKey: string;
  sourceType?: InvoiceScanSourceType;
}

export interface UpdateInvoiceScanInput {
  status?: InvoiceScanStatus;
  provider?: string | null;
  model?: string | null;
  rawExtraction?: Record<string, unknown> | null;
  normalizedDraft?: Record<string, unknown> | null;
  confidence?: number | null;
  error?: string | null;
  appliedDocumentId?: string | null;
}

export interface InvoiceScanFilters {
  status?: InvoiceScanStatus;
  limit?: number;
  offset?: number;
}

export interface InvoiceScanRepository {
  create(input: CreateInvoiceScanInput): Promise<InvoiceScan>;
  findById(tenantId: string, id: string): Promise<InvoiceScan | null>;
  findByDedupeKey(tenantId: string, dedupeKey: string): Promise<InvoiceScan | null>;
  update(tenantId: string, id: string, data: UpdateInvoiceScanInput): Promise<InvoiceScan>;
  list(
    tenantId: string,
    filters: InvoiceScanFilters,
  ): Promise<{ items: InvoiceScan[]; total: number }>;
}
