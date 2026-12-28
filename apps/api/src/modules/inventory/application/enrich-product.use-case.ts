import { Injectable, Logger } from '@nestjs/common';

import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { GenerateChatCompletionUseCase } from '@/core/ai-providers/application/generate-chat-completion.use-case';
import {
  AiAssistantDisabledError,
  AiInvalidChatInputError,
} from '@/core/ai-providers/domain/ai-errors';

export interface EnrichProductInput {
  name: string;
  sku?: string;
  category?: string;
  currentDescription?: string;
}

export interface ProductEnrichmentSuggestion {
  suggestedDescription?: string;
  suggestedCategory?: string;
  tags?: string[];
}

@Injectable()
export class EnrichProductUseCase {
  private readonly logger = new Logger(EnrichProductUseCase.name);

  constructor(
    private readonly chat: GenerateChatCompletionUseCase,
    private readonly flags: AIAssistantFlagService,
    private readonly metrics: BusinessMetricsService,
  ) {}

  async execute(tenantId: string, input: EnrichProductInput) {
    const started = Date.now();
    try {
      if (!(await this.flags.isEnabled(tenantId, 'inventory'))) {
        throw new AiAssistantDisabledError('inventory');
      }

      const name = (input.name ?? '').trim();
      if (!name) {
        throw new AiInvalidChatInputError('Product name is required for inventory enrichment');
      }

      const sanitizedInput = {
        name: name.slice(0, 200),
        sku: input.sku ? input.sku.trim().slice(0, 64) : undefined,
        category: input.category ? input.category.trim().slice(0, 64) : undefined,
        currentDescription: input.currentDescription
          ? input.currentDescription.trim().slice(0, 500)
          : undefined,
      };

      const prompt = `Analiza el siguiente producto de inventario y propón mejoras de contenido en formato JSON estrictamente válido: ${JSON.stringify(
        sanitizedInput,
      )}`;

      const result = await this.chat.execute(tenantId, {
        templateKey: 'inventory-enrich',
        templateVersion: 1,
        prompt: prompt.slice(0, 8000),
      });

      const rawContent = result.content ?? '';
      let parsed: ProductEnrichmentSuggestion | null = null;

      try {
        let jsonStr = rawContent.trim();
        // Remove markdown code fences if present
        if (jsonStr.startsWith('```')) {
          jsonStr = jsonStr.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
        }
        const parsedObj = JSON.parse(jsonStr);
        if (parsedObj && typeof parsedObj === 'object') {
          parsed = {
            suggestedDescription:
              typeof parsedObj.suggestedDescription === 'string'
                ? parsedObj.suggestedDescription.trim().slice(0, 1000)
                : undefined,
            suggestedCategory:
              typeof parsedObj.suggestedCategory === 'string'
                ? parsedObj.suggestedCategory.trim().slice(0, 128)
                : undefined,
            tags: Array.isArray(parsedObj.tags)
              ? parsedObj.tags
                  .filter((t: unknown) => typeof t === 'string')
                  .map((t: string) => t.trim().slice(0, 64))
                  .slice(0, 20)
              : undefined,
          };
        }
      } catch {
        parsed = null;
      }

      this.metrics.observeAIAssistant(tenantId, 'inventory', Date.now() - started, 'success');
      this.logger.log(
        JSON.stringify({
          tenantId,
          assistant: 'inventory',
          status: 'success',
          durationMs: Date.now() - started,
          provider: result.provider,
          model: result.model,
        }),
      );

      return {
        suggestion: rawContent,
        parsed,
        requiresHumanReview: true,
        model: result.model,
        provider: result.provider,
        templateKey: result.templateKey,
        templateVersion: result.templateVersion,
        ...(result.usage ? { usage: result.usage } : {}),
      };
    } catch (error) {
      this.metrics.observeAIAssistant(tenantId, 'inventory', Date.now() - started, 'error');
      this.logger.warn(
        JSON.stringify({
          tenantId,
          assistant: 'inventory',
          status: 'error',
          durationMs: Date.now() - started,
          code: error instanceof Error ? error.name : 'unknown',
        }),
      );
      throw error;
    }
  }
}
