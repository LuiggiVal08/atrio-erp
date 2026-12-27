import {
  AiAssistantDisabledError,
  AiProviderError,
} from '@/core/ai-providers/domain/ai-errors';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';
import { InventoryPhotoVisionAdapter } from '@/modules/inventory/infrastructure/inventory-photo-vision.adapter';
import { ReadProductPhotoUseCase } from '@/modules/inventory/application/read-product-photo.use-case';

describe('ReadProductPhotoUseCase', () => {
  let useCase: ReadProductPhotoUseCase;
  let visionAdapter: jest.Mocked<InventoryPhotoVisionAdapter>;
  let flags: jest.Mocked<AIAssistantFlagService>;
  let metrics: jest.Mocked<BusinessMetricsService>;

  const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';
  const INPUT = {
    buffer: Buffer.from('fake-image'),
    mimeType: 'image/jpeg',
    filename: 'test.jpg',
  };

  const VISION_RESULT = {
    fields: { description: 'Drill machine', category: 'Tools' },
    confidence: 0.9,
    provider: 'openai-compatible',
    model: 'gpt-4o',
  };

  beforeEach(() => {
    visionAdapter = {
      read: jest.fn().mockResolvedValue(VISION_RESULT),
    } as unknown as jest.Mocked<InventoryPhotoVisionAdapter>;

    flags = {
      isEnabled: jest.fn().mockResolvedValue(true),
    } as unknown as jest.Mocked<AIAssistantFlagService>;

    metrics = {
      observeAIAssistant: jest.fn(),
    } as unknown as jest.Mocked<BusinessMetricsService>;

    useCase = new ReadProductPhotoUseCase(visionAdapter, flags, metrics);
  });

  it('throws AiAssistantDisabledError and records error metric when inventory assistant flag is disabled', async () => {
    flags.isEnabled.mockResolvedValue(false);

    await expect(useCase.execute(TENANT_ID, INPUT)).rejects.toBeInstanceOf(
      AiAssistantDisabledError,
    );

    expect(visionAdapter.read).not.toHaveBeenCalled();
    expect(metrics.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'inventory',
      expect.any(Number),
      'error',
    );
  });

  it('successfully reads photo, records success metric, and returns fields with requiresHumanReview: true', async () => {
    const result = await useCase.execute(TENANT_ID, INPUT);

    expect(flags.isEnabled).toHaveBeenCalledWith(TENANT_ID, 'inventory');
    expect(visionAdapter.read).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      buffer: INPUT.buffer,
      mimeType: INPUT.mimeType,
      filename: INPUT.filename,
    });
    expect(metrics.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'inventory',
      expect.any(Number),
      'success',
    );
    expect(result).toEqual({
      ...VISION_RESULT,
      requiresHumanReview: true,
    });
  });

  it('propagates typed AI errors and records error metric', async () => {
    const aiError = new AiProviderError('upstream failure');
    visionAdapter.read.mockRejectedValue(aiError);

    await expect(useCase.execute(TENANT_ID, INPUT)).rejects.toBe(aiError);

    expect(metrics.observeAIAssistant).toHaveBeenCalledWith(
      TENANT_ID,
      'inventory',
      expect.any(Number),
      'error',
    );
  });
});
