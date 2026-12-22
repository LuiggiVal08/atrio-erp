export const VISION_EXTRACTION_ADAPTER = 'VISION_EXTRACTION_ADAPTER';

export interface VisionExtractionInput {
  buffer: Buffer;
  mimeType: string;
  filename: string;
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
