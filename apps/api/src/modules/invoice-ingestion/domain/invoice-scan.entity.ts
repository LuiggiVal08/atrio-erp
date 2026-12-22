export type InvoiceScanStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'READY_FOR_REVIEW'
  | 'FAILED'
  | 'APPLIED'
  | 'DISCARDED';

export type InvoiceScanSourceType = 'INVOICE' | 'RECEIPT';

export interface InvoiceScanData {
  id: string;
  tenantId: string;
  fileId: string;
  status: InvoiceScanStatus;
  sourceType: InvoiceScanSourceType;
  provider: string | null;
  model: string | null;
  rawExtraction: Record<string, unknown> | null;
  normalizedDraft: Record<string, unknown> | null;
  confidence: number | null;
  error: string | null;
  dedupeKey: string;
  appliedDocumentId: string | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}

export class InvoiceScan {
  constructor(public readonly data: InvoiceScanData) {}

  isReadyForReview(): boolean {
    return this.data.status === 'READY_FOR_REVIEW';
  }

  canApply(): boolean {
    return this.data.status === 'READY_FOR_REVIEW';
  }

  canDiscard(): boolean {
    return this.data.status === 'READY_FOR_REVIEW' || this.data.status === 'FAILED';
  }

  toJSON() {
    return {
      id: this.data.id,
      status: this.data.status,
      sourceType: this.data.sourceType,
      provider: this.data.provider,
      model: this.data.model,
      normalizedDraft: this.data.normalizedDraft,
      confidence: this.data.confidence,
      error: this.data.error,
      appliedDocumentId: this.data.appliedDocumentId,
      createdAt: this.data.createdAt,
      updatedAt: this.data.updatedAt,
    };
  }
}
