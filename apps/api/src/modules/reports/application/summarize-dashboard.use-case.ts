import { Injectable, Logger } from '@nestjs/common';

import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { GenerateChatCompletionUseCase } from '@/core/ai-providers/application/generate-chat-completion.use-case';
import { AiAssistantDisabledError } from '@/core/ai-providers/domain/ai-errors';

import { DashboardService } from './dashboard.service';

export type DashboardSummaryFocus = 'all' | 'sales' | 'inventory' | 'cash';

@Injectable()
export class SummarizeDashboardUseCase {
  private readonly logger = new Logger(SummarizeDashboardUseCase.name);
  constructor(
    private readonly dashboard: DashboardService,
    private readonly chat: GenerateChatCompletionUseCase,
    private readonly flags: AIAssistantFlagService,
    private readonly metrics: BusinessMetricsService,
  ) {}

  async execute(tenantId: string, focus: DashboardSummaryFocus = 'all') {
    const started = Date.now();
    try {
      if (!(await this.flags.isEnabled(tenantId, 'reports'))) {
        throw new AiAssistantDisabledError('reports');
      }
      const raw = await this.dashboard.getSummary(tenantId);
      // Whitelist scalar numeric KPI values only; never forward strings/PII to the model.
      const safeKpis: Record<string, number> = {};
      for (const [key, value] of Object.entries(raw ?? {})) {
        if (typeof value === 'number' && Number.isFinite(value)) {
          safeKpis[key] = value;
        }
        if (Object.keys(safeKpis).length >= 40) break;
      }
      const prompt = `Enfócate en "${focus}" usando solo estos KPIs (JSON): ${JSON.stringify(safeKpis)}. Resume y explica brevemente los puntos relevantes sin inventar datos.`;
      const result = await this.chat.execute(tenantId, {
        templateKey: 'reports-summary',
        templateVersion: 1,
        prompt: prompt.slice(0, 8000),
      });
      this.metrics.observeAIAssistant(tenantId, 'reports', Date.now() - started, 'success');
      this.logger.log(
        JSON.stringify({
          tenantId,
          assistant: 'reports',
          status: 'success',
          durationMs: Date.now() - started,
          provider: result.provider,
          model: result.model,
        }),
      );
      return {
        summary: result.content,
        model: result.model,
        provider: result.provider,
        templateKey: result.templateKey,
        templateVersion: result.templateVersion,
        ...(result.usage ? { usage: result.usage } : {}),
      };
    } catch (error) {
      this.metrics.observeAIAssistant(tenantId, 'reports', Date.now() - started, 'error');
      this.logger.warn(
        JSON.stringify({
          tenantId,
          assistant: 'reports',
          status: 'error',
          durationMs: Date.now() - started,
          code: error instanceof Error ? error.name : 'unknown',
        }),
      );
      throw error;
    }
  }
}
