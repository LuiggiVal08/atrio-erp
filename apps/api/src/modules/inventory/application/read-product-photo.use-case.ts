import { Injectable, Logger } from '@nestjs/common';

import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { AiAssistantDisabledError } from '@/core/ai-providers/domain/ai-errors';

import {
  InventoryPhotoVisionAdapter,
  InventoryPhotoVisionResult,
} from '../infrastructure/inventory-photo-vision.adapter';

export interface ReadProductPhotoInput {
  buffer: Buffer;
  mimeType: string;
  filename?: string;
}

export interface ReadProductPhotoOutput extends InventoryPhotoVisionResult {
  requiresHumanReview: true;
}

@Injectable()
export class ReadProductPhotoUseCase {
  private readonly logger = new Logger(ReadProductPhotoUseCase.name);

  constructor(
    private readonly visionAdapter: InventoryPhotoVisionAdapter,
    private readonly flags: AIAssistantFlagService,
    private readonly metrics: BusinessMetricsService,
  ) {}

  async execute(tenantId: string, input: ReadProductPhotoInput): Promise<ReadProductPhotoOutput> {
    const started = Date.now();
    try {
      if (!(await this.flags.isEnabled(tenantId, 'inventory'))) {
        throw new AiAssistantDisabledError('inventory');
      }

      const visionResult = await this.visionAdapter.read({
        tenantId,
        buffer: input.buffer,
        mimeType: input.mimeType,
        filename: input.filename,
      });

      const durationMs = Date.now() - started;
      this.metrics.observeAIAssistant(tenantId, 'inventory', durationMs, 'success');
      this.logger.log(
        JSON.stringify({
          tenantId,
          assistant: 'inventory',
          operation: 'photo-read',
          status: 'success',
          durationMs,
          provider: visionResult.provider,
          model: visionResult.model,
        }),
      );

      return {
        ...visionResult,
        requiresHumanReview: true,
      };
    } catch (error) {
      const durationMs = Date.now() - started;
      this.metrics.observeAIAssistant(tenantId, 'inventory', durationMs, 'error');
      this.logger.warn(
        JSON.stringify({
          tenantId,
          assistant: 'inventory',
          operation: 'photo-read',
          status: 'error',
          durationMs,
          code: error instanceof Error ? error.name : 'unknown',
        }),
      );
      throw error;
    }
  }
}
