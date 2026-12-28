import { Injectable, Logger } from '@nestjs/common';

import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { GenerateChatCompletionUseCase } from '@/core/ai-providers/application/generate-chat-completion.use-case';
import {
  AiAssistantDisabledError,
  AiInvalidChatInputError,
} from '@/core/ai-providers/domain/ai-errors';

export interface CategorizePurchaseLineInput {
  description: string;
  supplierCategory?: string;
  allowedCategories: string[];
  taxCode?: string;
}

@Injectable()
export class CategorizePurchaseLineUseCase {
  private readonly logger = new Logger(CategorizePurchaseLineUseCase.name);

  constructor(
    private readonly chat: GenerateChatCompletionUseCase,
    private readonly flags: AIAssistantFlagService,
    private readonly metrics: BusinessMetricsService,
  ) {}

  private redactPii(value: string): string {
    if (!value) return '';
    return value
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED]')
      .replace(/(?:\+?\d[\d\s().-]{6,}\d)/g, '[REDACTED]')
      .replace(/\b(?:RIF|CIF|NIT|RUC|NIF|ID|DOC)[:\s-]*[A-Z0-9-]{5,}\b/gi, '[REDACTED]');
  }

  async execute(tenantId: string, input: CategorizePurchaseLineInput) {
    const started = Date.now();
    try {
      if (!(await this.flags.isEnabled(tenantId, 'fiscal-purchasing'))) {
        throw new AiAssistantDisabledError('fiscal-purchasing');
      }

      const rawDescription = (input.description ?? '').trim();
      if (!rawDescription) {
        throw new AiInvalidChatInputError(
          'Purchase line description is required for categorization',
        );
      }

      const rawAllowed = input.allowedCategories;
      if (!Array.isArray(rawAllowed) || rawAllowed.length === 0 || rawAllowed.length > 30) {
        throw new AiInvalidChatInputError(
          'allowedCategories must be a non-empty array of up to 30 items',
        );
      }

      const allowedCategories: string[] = [];
      for (const cat of rawAllowed) {
        if (typeof cat !== 'string' || !cat.trim()) {
          throw new AiInvalidChatInputError('Each allowed category must be a non-empty string');
        }
        const trimmed = cat.trim();
        if (trimmed.length > 80) {
          throw new AiInvalidChatInputError('Allowed category exceeds max length of 80 characters');
        }
        if (!allowedCategories.includes(trimmed)) {
          allowedCategories.push(trimmed);
        }
      }

      const description = this.redactPii(rawDescription).slice(0, 300);
      const supplierCategory = input.supplierCategory
        ? this.redactPii(input.supplierCategory.trim()).slice(0, 80)
        : undefined;
      const taxCode = input.taxCode ? this.redactPii(input.taxCode.trim()).slice(0, 20) : undefined;

      const payload = {
        description,
        supplierCategory,
        allowedCategories,
        taxCode,
      };

      const prompt = `Categoriza la siguiente línea de compra o factura seleccionando EXACTAMENTE una categoría de la lista blanca permitida. Devuelve estrictamente un objeto JSON con {"category": string, "confidence": number, "reason": string}. Datos: ${JSON.stringify(
        payload,
      )}`;

      const result = await this.chat.execute(tenantId, {
        templateKey: 'purchasing-categorize',
        templateVersion: 1,
        prompt: prompt.slice(0, 4000),
      });

      const durationMs = Date.now() - started;
      this.metrics.observeAIAssistant(tenantId, 'fiscal-purchasing', durationMs, 'success');
      this.logger.log(
        JSON.stringify({
          tenantId,
          assistant: 'fiscal-purchasing',
          status: 'success',
          durationMs,
          provider: result.provider,
          model: result.model,
        }),
      );

      let suggestion: { category: string; confidence: number; reason: string } | null = null;
      try {
        let rawContent = (result.content ?? '').trim();
        if (rawContent.startsWith('```json')) {
          rawContent = rawContent
            .replace(/^```json/, '')
            .replace(/```$/, '')
            .trim();
        } else if (rawContent.startsWith('```')) {
          rawContent = rawContent.replace(/^```/, '').replace(/```$/, '').trim();
        }

        const parsed = JSON.parse(rawContent);
        if (
          parsed &&
          typeof parsed === 'object' &&
          typeof parsed.category === 'string' &&
          allowedCategories.includes(parsed.category.trim()) &&
          typeof parsed.confidence === 'number' &&
          !isNaN(parsed.confidence) &&
          isFinite(parsed.confidence) &&
          typeof parsed.reason === 'string' &&
          parsed.reason.trim().length <= 200
        ) {
          const confidence = Math.max(0, Math.min(1, parsed.confidence));
          suggestion = {
            category: parsed.category.trim(),
            confidence,
            reason: parsed.reason.trim(),
          };
        }
      } catch {
        this.logger.warn(
          JSON.stringify({
            tenantId,
            assistant: 'fiscal-purchasing',
            status: 'parse-warning',
            messageLength: result.content?.length ?? 0,
          }),
        );
      }

      return {
        suggestion,
        allowedCategories,
        requiresHumanReview: true,
        model: result.model,
        provider: result.provider,
        templateKey: result.templateKey,
        templateVersion: result.templateVersion,
      };
    } catch (error) {
      const durationMs = Date.now() - started;
      this.metrics.observeAIAssistant(tenantId, 'fiscal-purchasing', durationMs, 'error');
      this.logger.error(
        JSON.stringify({
          tenantId,
          assistant: 'fiscal-purchasing',
          status: 'error',
          durationMs,
          code: error instanceof Error ? error.name : 'unknown',
        }),
      );
      throw error;
    }
  }
}
