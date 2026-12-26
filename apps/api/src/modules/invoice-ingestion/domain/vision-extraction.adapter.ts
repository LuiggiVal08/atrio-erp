import type { InvoiceScanSourceType } from './invoice-scan.entity';

export const VISION_EXTRACTION_ADAPTER = 'VISION_EXTRACTION_ADAPTER';

export interface VisionExtractionInput {
  buffer: Buffer;
  mimeType: string;
  filename: string;
  /** Tenant that owns the scan; enables per-tenant provider resolution. */
  tenantId?: string;
  /** Extraction variant selecting the output schema (defaults to INVOICE). */
  sourceType?: InvoiceScanSourceType;
}

export interface VisionExtractionResult {
  fields: Record<string, unknown>;
  confidence: number | null;
  provider: string;
  model: string;
}

export interface VisionExtractionAdapter {
  extract(input: VisionExtractionInput): Promise<VisionExtractionResult>;
}
