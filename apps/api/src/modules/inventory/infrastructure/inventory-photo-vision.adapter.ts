import { Injectable, Logger } from '@nestjs/common';

import { AIProviderResolver } from '@/core/ai-providers/application/ai-provider.resolver';
import { AiInvalidChatInputError, AiProviderError } from '@/core/ai-providers/domain/ai-errors';

import {
  INVENTORY_PHOTO_READ_SCHEMA,
  InventoryPhotoReadFields,
} from './inventory-photo-read-schema';

const MAX_BUFFER_BYTES = 10 * 1024 * 1024; // 10 MiB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const CONFIDENCE_WITH_USAGE = 0.9;
const CONFIDENCE_WITHOUT_USAGE = 0.6;

export interface InventoryPhotoVisionInput {
  tenantId: string;
  buffer: Buffer;
  mimeType: string;
  filename?: string;
}

export interface InventoryPhotoVisionResult {
  fields: InventoryPhotoReadFields;
  confidence: number;
  provider: string;
  model: string;
}

@Injectable()
export class InventoryPhotoVisionAdapter {
  private readonly logger = new Logger(InventoryPhotoVisionAdapter.name);

  constructor(private readonly resolver: AIProviderResolver) {}

  async read(input: InventoryPhotoVisionInput): Promise<InventoryPhotoVisionResult> {
    this.assertInputGuard(input);

    const provider = await this.resolver.resolve(input.tenantId, 'vision');

    const result = await provider.vision({
      buffer: input.buffer,
      mimeType: input.mimeType,
      filename: input.filename ?? 'photo.jpg',
    });

    const fields = this.parseAndValidate(result.text);

    return {
      fields,
      confidence: result.usage ? CONFIDENCE_WITH_USAGE : CONFIDENCE_WITHOUT_USAGE,
      provider: result.provider,
      model: result.model,
    };
  }

  private assertInputGuard(input: InventoryPhotoVisionInput): void {
    if (!input.buffer || input.buffer.length === 0) {
      throw new AiInvalidChatInputError('Inventory photo vision requires a non-empty file');
    }
    if (input.buffer.length > MAX_BUFFER_BYTES) {
      throw new AiInvalidChatInputError(
        `Inventory photo vision accepts files up to 10 MiB (got ${input.buffer.length} bytes)`,
      );
    }
    if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
      throw new AiInvalidChatInputError(
        `Inventory photo vision does not support mime type "${input.mimeType}"`,
      );
    }
  }

  private parseAndValidate(text: string): InventoryPhotoReadFields {
    let parsedJson: unknown;
    try {
      const trimmed = text
        .trim()
        .replace(/^```(?:json)?/i, '')
        .replace(/```$/, '')
        .trim();
      parsedJson = JSON.parse(trimmed);
    } catch {
      this.logger.warn(`Inventory photo vision response is not valid JSON (${text.length} chars)`);
      throw new AiProviderError('Vision provider returned a response that is not valid JSON');
    }

    if (!parsedJson || typeof parsedJson !== 'object' || Array.isArray(parsedJson)) {
      throw new AiProviderError('Vision provider did not return a JSON object');
    }

    const validation = INVENTORY_PHOTO_READ_SCHEMA.strict().safeParse(parsedJson);
    if (!validation.success) {
      this.logger.warn(
        `Inventory photo vision schema validation failed (${validation.error.issues.length} issue(s))`,
      );
      throw new AiProviderError('Vision provider returned invalid product photo analysis');
    }

    return validation.data;
  }
}
