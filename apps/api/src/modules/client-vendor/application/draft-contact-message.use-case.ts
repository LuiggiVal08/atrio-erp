import { Injectable, Logger } from '@nestjs/common';

import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { GenerateChatCompletionUseCase } from '@/core/ai-providers/application/generate-chat-completion.use-case';
import {
  AiAssistantDisabledError,
  AiInvalidChatInputError,
} from '@/core/ai-providers/domain/ai-errors';

export interface DraftContactMessageInput {
  partnerName: string;
  purpose: 'payment-reminder' | 'order-confirmation' | 'general';
  amount?: number;
  currency?: string;
  contextNote?: string;
}

@Injectable()
export class DraftContactMessageUseCase {
  private readonly logger = new Logger(DraftContactMessageUseCase.name);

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

  async execute(tenantId: string, input: DraftContactMessageInput) {
    const started = Date.now();
    try {
      if (!(await this.flags.isEnabled(tenantId, 'contacts'))) {
        throw new AiAssistantDisabledError('contacts');
      }

      const rawPartnerName = (input.partnerName ?? '').trim();
      if (!rawPartnerName) {
        throw new AiInvalidChatInputError('Partner name is required for contact message drafting');
      }

      const partnerName = this.redactPii(rawPartnerName);

      const purpose = input.purpose;
      if (!['payment-reminder', 'order-confirmation', 'general'].includes(purpose)) {
        throw new AiInvalidChatInputError('Valid purpose is required for contact message drafting');
      }

      const currency = input.currency ? input.currency.trim().toUpperCase() : undefined;
      if (currency && currency.length !== 3) {
        throw new AiInvalidChatInputError('Currency must be a 3-letter ISO code');
      }

      const amount = input.amount !== undefined ? Number(input.amount) : undefined;
      if (amount !== undefined && (isNaN(amount) || amount < 0 || !isFinite(amount))) {
        throw new AiInvalidChatInputError('Amount must be a non-negative number');
      }

      const rawContextNote = input.contextNote ? input.contextNote.trim() : undefined;
      const contextNote = rawContextNote ? this.redactPii(rawContextNote).slice(0, 500) : undefined;

      const sanitizedInput = {
        partnerName: partnerName.slice(0, 120),
        purpose,
        amount,
        currency,
        contextNote,
      };

      const prompt = `Redacta un mensaje comercial para el siguiente socio de negocio (nunca incluyas ni solicites emails personales, teléfonos o IDs fiscales): ${JSON.stringify(
        sanitizedInput,
      )}`;

      const result = await this.chat.execute(tenantId, {
        templateKey: 'contact-draft',
        templateVersion: 1,
        prompt: prompt.slice(0, 4000),
      });

      const durationMs = Date.now() - started;
      this.metrics.observeAIAssistant(tenantId, 'contacts', durationMs, 'success');
      this.logger.log(
        JSON.stringify({
          tenantId,
          assistant: 'contacts',
          status: 'success',
          durationMs,
          provider: result.provider,
          model: result.model,
        }),
      );

      return {
        draft: (result.content ?? '').trim(),
        requiresHumanReview: true,
        model: result.model,
        provider: result.provider,
        templateKey: result.templateKey,
        templateVersion: result.templateVersion,
      };
    } catch (error) {
      const durationMs = Date.now() - started;
      this.metrics.observeAIAssistant(tenantId, 'contacts', durationMs, 'error');
      this.logger.error(
        JSON.stringify({
          tenantId,
          assistant: 'contacts',
          status: 'error',
          durationMs,
          code: error instanceof Error ? error.name : 'unknown',
        }),
      );
      throw error;
    }
  }
}
