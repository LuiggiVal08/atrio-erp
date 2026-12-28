import { Test, TestingModule } from '@nestjs/testing';

import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { GenerateChatCompletionUseCase } from '@/core/ai-providers/application/generate-chat-completion.use-case';
import {
  AiAssistantDisabledError,
  AiInvalidChatInputError,
  AiNotConfiguredError,
} from '@/core/ai-providers/domain/ai-errors';
import { CategorizePurchaseLineUseCase } from '@/modules/purchasing/application/categorize-purchase-line.use-case';

describe('CategorizePurchaseLineUseCase', () => {
  let useCase: CategorizePurchaseLineUseCase;
  let chatMock: jest.Mocked<GenerateChatCompletionUseCase>;
  let flagsMock: jest.Mocked<AIAssistantFlagService>;
  let metricsMock: jest.Mocked<BusinessMetricsService>;

  beforeEach(async () => {
    chatMock = { execute: jest.fn() } as unknown as jest.Mocked<GenerateChatCompletionUseCase>;
    flagsMock = { isEnabled: jest.fn() } as unknown as jest.Mocked<AIAssistantFlagService>;
    metricsMock = {
      observeAIAssistant: jest.fn(),
    } as unknown as jest.Mocked<BusinessMetricsService>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategorizePurchaseLineUseCase,
        { provide: GenerateChatCompletionUseCase, useValue: chatMock },
        { provide: AIAssistantFlagService, useValue: flagsMock },
        { provide: BusinessMetricsService, useValue: metricsMock },
      ],
    }).compile();

    useCase = module.get<CategorizePurchaseLineUseCase>(CategorizePurchaseLineUseCase);
  });

  it('throws AiAssistantDisabledError when flag is disabled', async () => {
    flagsMock.isEnabled.mockResolvedValue(false);

    await expect(
      useCase.execute('tenant-1', {
        description: 'Office supplies',
        allowedCategories: ['Supplies', 'Services'],
      }),
    ).rejects.toThrow(AiAssistantDisabledError);

    expect(metricsMock.observeAIAssistant).toHaveBeenCalledWith(
      'tenant-1',
      'fiscal-purchasing',
      expect.any(Number),
      'error',
    );
    expect(chatMock.execute).not.toHaveBeenCalled();
  });

  it('categorizes purchase line successfully when enabled and valid JSON returned', async () => {
    flagsMock.isEnabled.mockResolvedValue(true);
    chatMock.execute.mockResolvedValue({
      content: JSON.stringify({
        category: 'Supplies',
        confidence: 0.95,
        reason: 'Office stationery',
      }),
      model: 'test-model',
      provider: 'test-provider',
      templateKey: 'purchasing-categorize',
      templateVersion: 1,
      usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
    });

    const result = await useCase.execute('tenant-1', {
      description: 'Paper reams with email test@example.com and RIF J-12345678-9',
      allowedCategories: ['Supplies', 'Services'],
      supplierCategory: 'Vendor',
      taxCode: 'IVA16 with RIF J-12345678-9',
    });

    expect(result).toEqual({
      suggestion: { category: 'Supplies', confidence: 0.95, reason: 'Office stationery' },
      allowedCategories: ['Supplies', 'Services'],
      requiresHumanReview: true,
      model: 'test-model',
      provider: 'test-provider',
      templateKey: 'purchasing-categorize',
      templateVersion: 1,
    });

    expect(metricsMock.observeAIAssistant).toHaveBeenCalledWith(
      'tenant-1',
      'fiscal-purchasing',
      expect.any(Number),
      'success',
    );
    expect(chatMock.execute).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({
        templateKey: 'purchasing-categorize',
        templateVersion: 1,
        prompt: expect.not.stringContaining('test@example.com'),
      }),
    );
  });

  it('returns suggestion null gracefully when category is outside whitelist', async () => {
    flagsMock.isEnabled.mockResolvedValue(true);
    chatMock.execute.mockResolvedValue({
      content: JSON.stringify({ category: 'Unallowed', confidence: 0.99, reason: 'Invalid' }),
      model: 'test-model',
      provider: 'test-provider',
      templateKey: 'purchasing-categorize',
      templateVersion: 1,
      usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
    });

    const result = await useCase.execute('tenant-1', {
      description: 'Paper',
      allowedCategories: ['Supplies', 'Services'],
    });

    expect(result.suggestion).toBeNull();
    expect(result.requiresHumanReview).toBe(true);
  });

  it('throws AiInvalidChatInputError on empty or invalid allowedCategories', async () => {
    flagsMock.isEnabled.mockResolvedValue(true);

    await expect(
      useCase.execute('tenant-1', {
        description: 'Paper',
        allowedCategories: [],
      }),
    ).rejects.toThrow(AiInvalidChatInputError);

    await expect(
      useCase.execute('tenant-1', {
        description: 'Paper',
        allowedCategories: [''],
      }),
    ).rejects.toThrow(AiInvalidChatInputError);
  });

  it('propagates AiNotConfiguredError and records metrics error', async () => {
    flagsMock.isEnabled.mockResolvedValue(true);
    chatMock.execute.mockRejectedValue(new AiNotConfiguredError());

    await expect(
      useCase.execute('tenant-1', {
        description: 'Paper',
        allowedCategories: ['Supplies'],
      }),
    ).rejects.toThrow(AiNotConfiguredError);

    expect(metricsMock.observeAIAssistant).toHaveBeenCalledWith(
      'tenant-1',
      'fiscal-purchasing',
      expect.any(Number),
      'error',
    );
  });
});
