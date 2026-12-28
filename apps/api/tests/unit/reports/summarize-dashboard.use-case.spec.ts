import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { GenerateChatCompletionUseCase } from '@/core/ai-providers/application/generate-chat-completion.use-case';
import {
  AiAssistantDisabledError,
  AiNotConfiguredError,
} from '@/core/ai-providers/domain/ai-errors';
import { DashboardService } from '@/modules/reports/application/dashboard.service';
import { SummarizeDashboardUseCase } from '@/modules/reports/application/summarize-dashboard.use-case';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';

describe('SummarizeDashboardUseCase', () => {
  let useCase: SummarizeDashboardUseCase;
  let dashboardService: jest.Mocked<DashboardService>;
  let chatUseCase: jest.Mocked<GenerateChatCompletionUseCase>;
  let flagService: jest.Mocked<AIAssistantFlagService>;
  let metricsService: jest.Mocked<BusinessMetricsService>;

  beforeEach(() => {
    dashboardService = {
      getSummary: jest.fn().mockResolvedValue({
        totalSales: 1500.5,
        orderCount: 42,
        secretNote: 'Client John Doe confidential PII',
      }),
    } as unknown as jest.Mocked<DashboardService>;

    chatUseCase = {
      execute: jest.fn().mockResolvedValue({
        content: 'Summary of KPIs',
        model: 'test-model',
        provider: 'openai-compatible',
        templateKey: 'reports-summary',
        templateVersion: 1,
        usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
      }),
    } as unknown as jest.Mocked<GenerateChatCompletionUseCase>;

    flagService = {
      isEnabled: jest.fn().mockResolvedValue(true),
    } as unknown as jest.Mocked<AIAssistantFlagService>;

    metricsService = {
      observeAIAssistant: jest.fn(),
    } as unknown as jest.Mocked<BusinessMetricsService>;

    useCase = new SummarizeDashboardUseCase(
      dashboardService,
      chatUseCase,
      flagService,
      metricsService,
    );
  });

  it('throws AiAssistantDisabledError and records error metric when flag is disabled', async () => {
    flagService.isEnabled.mockResolvedValue(false);

    await expect(useCase.execute(TENANT_ID, 'all')).rejects.toBeInstanceOf(
      AiAssistantDisabledError,
    );
    expect(dashboardService.getSummary).not.toHaveBeenCalled();
    expect(chatUseCase.execute).not.toHaveBeenCalled();
    expect(metricsService.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'reports',
      expect.any(Number),
      'error',
    );
  });

  it('calls chat with correct template and numeric-only KPI prompt when flag is enabled', async () => {
    const result = await useCase.execute(TENANT_ID, 'sales');

    expect(flagService.isEnabled).toHaveBeenCalledWith(TENANT_ID, 'reports');
    expect(dashboardService.getSummary).toHaveBeenCalledWith(TENANT_ID);
    expect(chatUseCase.execute).toHaveBeenCalledWith(
      TENANT_ID,
      expect.objectContaining({
        templateKey: 'reports-summary',
        templateVersion: 1,
        prompt: expect.any(String),
      }),
    );

    const callArg = chatUseCase.execute.mock.calls[0][1];
    expect(callArg.prompt).toContain('totalSales');
    expect(callArg.prompt).toContain('orderCount');
    expect(callArg.prompt).not.toContain('John Doe');
    expect(callArg.prompt).not.toContain('secretNote');

    expect(metricsService.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'reports',
      expect.any(Number),
      'success',
    );
    expect(result).toEqual({
      summary: 'Summary of KPIs',
      model: 'test-model',
      provider: 'openai-compatible',
      templateKey: 'reports-summary',
      templateVersion: 1,
      usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
    });
  });

  it('propagates AiNotConfiguredError and records error metric', async () => {
    chatUseCase.execute.mockRejectedValue(new AiNotConfiguredError());

    await expect(useCase.execute(TENANT_ID, 'all')).rejects.toBeInstanceOf(AiNotConfiguredError);
    expect(metricsService.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'reports',
      expect.any(Number),
      'error',
    );
  });
});
