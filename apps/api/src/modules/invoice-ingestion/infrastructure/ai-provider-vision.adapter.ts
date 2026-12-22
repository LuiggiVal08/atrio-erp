import { Injectable, Logger, Inject } from '@nestjs/common';

import { AI_PROVIDER, AIProvider } from '@/core/ai-providers/domain/ai-provider.interface';

import {
  VisionExtractionAdapter,
  VisionExtractionInput,
  VisionExtractionResult,
} from '../domain/vision-extraction.adapter';

@Injectable()
export class AIProviderVisionAdapter implements VisionExtractionAdapter {
  private readonly logger = new Logger(AIProviderVisionAdapter.name);

  constructor(@Inject(AI_PROVIDER) private readonly aiProvider: AIProvider) {}

  async extract(input: VisionExtractionInput): Promise<VisionExtractionResult> {
    const result = await this.aiProvider.vision({
      buffer: input.buffer,
      mimeType: input.mimeType,
      filename: input.filename,
    });

    // Intentar parsear el texto como JSON (el modelo debería devolver JSON puro)
    let fields: Record<string, unknown>;
    try {
      const trimmed = result.text
        .trim()
        .replace(/^```(?:json)?/i, '')
        .replace(/```$/, '')
        .trim();
      fields = JSON.parse(trimmed);
      if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
        throw new Error('Vision provider did not return a JSON object');
      }
    } catch (error) {
      this.logger.warn(
        `Failed to parse vision response as JSON: ${(error as Error).message}. Raw: ${result.text.slice(0, 200)}`,
      );
      fields = { _raw_text: result.text, _parse_error: true };
    }

    return {
      fields,
      confidence: result.usage ? 0.9 : null,
      provider: result.provider,
      model: result.model,
    };
  }
}
