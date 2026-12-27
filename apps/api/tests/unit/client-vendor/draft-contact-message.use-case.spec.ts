import { DraftContactMessageUseCase } from '@/modules/client-vendor/application/draft-contact-message.use-case';
import { GenerateChatCompletionUseCase } from '@/core/ai-providers/application/generate-chat-completion.use-case';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';
import { AiAssistantDisabledError, AiNotConfiguredError } from '@/core/ai-providers/domain/ai-errors';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';

describe('DraftContactMessageUseCase', () => {
  let useCase: DraftContactMessageUseCase;
  let chatUseCase: jest.Mocked<GenerateChatCompletionUseCase>;
  let flagService: jest.Mocked<AIAssistantFlagService>;
  let metricsService: jest.Mocked<BusinessMetricsService>;

  beforeEach(() => {
    chatUseCase = {
      execute: jest.fn().mockResolvedValue({
        content: 'Estimado cliente, le recordamos su pago pendiente.',
        model: 'test-model',
        provider: 'openai-compatible',
        templateKey: 'contact-draft',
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

    useCase = new DraftContactMessageUseCase(chatUseCase, flagService, metricsService);
  });

  it('throws AiAssistantDisabledError and records error metric when flag is disabled', async () => {
    flagService.isEnabled.mockResolvedValue(false);

    await expect(
      useCase.execute(TENANT_ID, { partnerName: 'ACME Corp', purpose: 'payment-reminder' }),
    ).rejects.toBeInstanceOf(AiAssistantDisabledError);

    expect(chatUseCase.execute).not.toHaveBeenCalled();
    expect(metricsService.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'contacts',
      expect.any(Number),
      'error',
    );
  });

  it('calls chat with correct template and sanitized fields when flag is enabled', async () => {
    const input = {
      partnerName: '  ACME Corp  ',
      purpose: 'payment-reminder' as const,
      amount: 1500,
      currency: 'USD',
      contextNote: '  Invoice #1023  ',
    };

    const result = await useCase.execute(TENANT_ID, input);

    expect(flagService.isEnabled).toHaveBeenCalledWith(TENANT_ID, 'contacts');
    expect(chatUseCase.execute).toHaveBeenCalledWith(
      TENANT_ID,
      expect.objectContaining({
        templateKey: 'contact-draft',
        templateVersion: 1,
        prompt: expect.any(String),
      }),
    );

    const callArg = chatUseCase.execute.mock.calls[0][1];
    expect(callArg.prompt).toContain('ACME Corp');
    expect(callArg.prompt).toContain('payment-reminder');
    expect(callArg.prompt).toContain('1500');
    expect(callArg.prompt).toContain('USD');
    expect(callArg.prompt).toContain('Invoice #1023');

    expect(metricsService.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'contacts',
      expect.any(Number),
      'success',
    );
    expect(result).toEqual({
      draft: 'Estimado cliente, le recordamos su pago pendiente.',
      requiresHumanReview: true,
      model: 'test-model',
      provider: 'openai-compatible',
      templateKey: 'contact-draft',
      templateVersion: 1,
    });
  });

  it('propagates AiNotConfiguredError and records error metric', async () => {
    chatUseCase.execute.mockRejectedValue(new AiNotConfiguredError('openai'));

    await expect(
      useCase.execute(TENANT_ID, { partnerName: 'ACME Corp', purpose: 'general' }),
    ).rejects.toBeInstanceOf(AiNotConfiguredError);

    expect(metricsService.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'contacts',
      expect.any(Number),
      'error',
    );
  });
});
