import { Injectable, Logger } from '@nestjs/common';

import { AIProviderResolver } from '@/core/ai-providers/application/ai-provider.resolver';
import {
  AiInvalidChatInputError,
  AiProviderError,
} from '@/core/ai-providers/domain/ai-errors';

import {
  VisionExtractionAdapter,
  VisionExtractionInput,
  VisionExtractionResult,
} from '../domain/vision-extraction.adapter';
import { getExtractionSchema } from './extraction-schemas';

const MAX_BUFFER_BYTES = 10 * 1024 * 1024; // 10 MiB
const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

const CONFIDENCE_WITH_USAGE = 0.9;
const CONFIDENCE_WITHOUT_USAGE = 0.6;

/**
 * Vision extraction backed by the core AI provider layer, resolved per tenant
 * (enabled BYO config → platform default). Enforces size/mime guards, parses
 * and schema-validates the model JSON output, and throws typed errors
 * (`AiInvalidChatInputError`, `AiProviderError`) while propagating resolver
 * errors (`AiNotConfiguredError`, `AiCapabilityUnsupportedError`) untouched.
 */
@Injectable()
export class AIProviderVisionAdapter implements VisionExtractionAdapter {
  private readonly logger = new Logger(AIProviderVisionAdapter.name);

  constructor(private readonly resolver: AIProviderResolver) {}

  async extract(input: VisionExtractionInput): Promise<VisionExtractionResult> {
    this.assertInputGuard(input);

    const provider = await this.resolver.resolve(input.tenantId, 'vision');

    const result = await provider.vision({
      buffer: input.buffer,
      mimeType: input.mimeType,
      filename: input.filename,
    });

    const fields = this.parseExtraction(result.text, input.sourceType ?? 'INVOICE');

    return {
      fields,
      confidence: result.usage ? CONFIDENCE_WITH_USAGE : CONFIDENCE_WITHOUT_USAGE,
      provider: result.provider,
      model: result.model,
    };
  }

  private assertInputGuard(input: VisionExtractionInput): void {
    if (!input.buffer || input.buffer.length === 0) {
      throw new AiInvalidChatInputError('Vision extraction requires a non-empty file');
    }
    if (input.buffer.length > MAX_BUFFER_BYTES) {
      throw new AiInvalidChatInputError(
        `Vision extraction accepts files up to 10 MiB (got ${input.buffer.length} bytes)`,
      );
    }
    if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
      throw new AiInvalidChatInputError(
        `Vision extraction does not support mime type "${input.mimeType}"`,
      );
    }
  }

  private parseExtraction(
    text: string,
    sourceType: 'INVOICE' | 'RECEIPT',
  ): Record<string, unknown> {
    let parsedJson: unknown;
    try {
      const trimmed = text
        .trim()
        .replace(/^```(?:json)?/i, '')
        .replace(/```$/, '')
        .trim();
      parsedJson = JSON.parse(trimmed);
    } catch {
      this.logger.warn(`Vision response is not valid JSON (${text.length} chars)`);
      throw new AiProviderError('Vision provider returned a response that is not valid JSON');
    }

    if (!parsedJson || typeof parsedJson !== 'object' || Array.isArray(parsedJson)) {
      throw new AiProviderError('Vision provider did not return a JSON object');
    }

    const fields = parsedJson as Record<string, unknown>;
    const validation = getExtractionSchema(sourceType).safeParse(fields);
    if (!validation.success) {
      this.logger.warn(
        `Vision extraction failed ${sourceType} schema validation (${validation.error.issues.length} issue(s))`,
      );
      throw new AiProviderError(
        `Vision extraction did not produce the expected ${sourceType} fields`,
      );
    }

    // Keep the original object (extra keys included); the schema is a guard, not a filter.
    return fields;
  }
}
