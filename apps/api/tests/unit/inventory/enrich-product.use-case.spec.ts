import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { GenerateChatCompletionUseCase } from '@/core/ai-providers/application/generate-chat-completion.use-case';
import {
  AiAssistantDisabledError,
  AiNotConfiguredError,
} from '@/core/ai-providers/domain/ai-errors';
import { EnrichProductUseCase } from '@/modules/inventory/application/enrich-product.use-case';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';

describe('EnrichProductUseCase', () => {
  let useCase: EnrichProductUseCase;
  let chatUseCase: jest.Mocked<GenerateChatCompletionUseCase>;
  let flagService: jest.Mocked<AIAssistantFlagService>;
  let metricsService: jest.Mocked<BusinessMetricsService>;

  beforeEach(() => {
    chatUseCase = {
      execute: jest.fn().mockResolvedValue({
        content:
          '{"suggestedDescription": "Great product", "suggestedCategory": "Tools", "tags": ["hardware"]}',
        model: 'test-model',
        provider: 'openai-compatible',
        templateKey: 'inventory-enrich',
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

    useCase = new EnrichProductUseCase(chatUseCase, flagService, metricsService);
  });

  it('throws AiAssistantDisabledError and records error metric when flag is disabled', async () => {
    flagService.isEnabled.mockResolvedValue(false);

    await expect(
      useCase.execute(TENANT_ID, { name: 'Hammer', sku: 'HAM-01' }),
    ).rejects.toBeInstanceOf(AiAssistantDisabledError);

    expect(chatUseCase.execute).not.toHaveBeenCalled();
    expect(metricsService.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'inventory',
      expect.any(Number),
      'error',
    );
  });

  it('calls chat with correct template and sanitized product fields when flag is enabled', async () => {
    const input = {
      name: '  Hammer 16oz  ',
      sku: '  HAM-16  ',
      category: '  Tools  ',
      currentDescription: '  Heavy duty hammer  ',
    };

    const result = await useCase.execute(TENANT_ID, input);

    expect(flagService.isEnabled).toHaveBeenCalledWith(TENANT_ID, 'inventory');
    expect(chatUseCase.execute).toHaveBeenCalledWith(
      TENANT_ID,
      expect.objectContaining({
        templateKey: 'inventory-enrich',
        templateVersion: 1,
        prompt: expect.any(String),
      }),
    );

    const callArg = chatUseCase.execute.mock.calls[0][1];
    expect(callArg.prompt).toContain('Hammer 16oz');
    expect(callArg.prompt).toContain('HAM-16');
    expect(callArg.prompt).toContain('Tools');
    expect(callArg.prompt).toContain('Heavy duty hammer');

    expect(metricsService.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'inventory',
      expect.any(Number),
      'success',
    );
    expect(result).toEqual({
      suggestion:
        '{"suggestedDescription": "Great product", "suggestedCategory": "Tools", "tags": ["hardware"]}',
      parsed: {
        suggestedDescription: 'Great product',
        suggestedCategory: 'Tools',
        tags: ['hardware'],
      },
      requiresHumanReview: true,
      model: 'test-model',
      provider: 'openai-compatible',
      templateKey: 'inventory-enrich',
      templateVersion: 1,
      usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
    });
  });

  it('parses JSON robustly even when wrapped in markdown code fences', async () => {
    chatUseCase.execute.mockResolvedValue({
      content: '```json\n{"suggestedDescription": "Fenced", "tags": ["a", "b"]}\n```',
      model: 'test-model',
      provider: 'openai-compatible',
      templateKey: 'inventory-enrich',
      templateVersion: 1,
    });

    const result = await useCase.execute(TENANT_ID, { name: 'Test' });
    expect(result.parsed).toEqual({
      suggestedDescription: 'Fenced',
      suggestedCategory: undefined,
      tags: ['a', 'b'],
    });
  });

  it('returns parsed as null gracefully when chat content is malformed JSON', async () => {
    chatUseCase.execute.mockResolvedValue({
      content: 'Not a JSON response',
      model: 'test-model',
      provider: 'openai-compatible',
      templateKey: 'inventory-enrich',
      templateVersion: 1,
    });

    const result = await useCase.execute(TENANT_ID, { name: 'Test' });
    expect(result.suggestion).toBe('Not a JSON response');
    expect(result.parsed).toBeNull();
    expect(result.requiresHumanReview).toBe(true);
  });

  it('propagates AiNotConfiguredError and records error metric', async () => {
    chatUseCase.execute.mockRejectedValue(new AiNotConfiguredError());

    await expect(useCase.execute(TENANT_ID, { name: 'Test' })).rejects.toBeInstanceOf(
      AiNotConfiguredError,
    );
    expect(metricsService.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'inventory',
      expect.any(Number),
      'error',
    );
  });
});
