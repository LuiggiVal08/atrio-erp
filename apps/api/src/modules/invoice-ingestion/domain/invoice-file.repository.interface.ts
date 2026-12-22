export const INVOICE_FILES_REPOSITORY = 'INVOICE_FILES_REPOSITORY';

export interface CreateInvoiceFileInput {
  tenantId: string;
  originalName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: bigint;
  checksumSha256: string;
  uploadedById: string;
}

export interface InvoiceFileRecord {
  id: string;
  tenantId: string;
  originalName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: bigint;
  checksumSha256: string;
  uploadedById: string;
}

export interface InvoiceFilesRepository {
  create(input: CreateInvoiceFileInput): Promise<InvoiceFileRecord>;
  findById(tenantId: string, id: string): Promise<InvoiceFileRecord | null>;
}
