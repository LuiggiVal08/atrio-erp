import {
  AiInvalidChatInputError,
  AiProviderError,
} from '@/core/ai-providers/domain/ai-errors';
import { AIProviderResolver } from '@/core/ai-providers/application/ai-provider.resolver';
import { InventoryPhotoVisionAdapter } from '../../../src/modules/inventory/infrastructure/inventory-photo-vision.adapter';

describe('InventoryPhotoVisionAdapter', () => {
  let adapter: InventoryPhotoVisionAdapter;
  let resolver: jest.Mocked<AIProviderResolver>;
  let mockProvider: { vision: jest.Mock };

  beforeEach(() => {
    mockProvider = {
      vision: jest.fn(),
    };
    resolver = {
      resolve: jest.fn().mockResolvedValue(mockProvider),
    } as unknown as jest.Mocked<AIProviderResolver>;

    adapter = new InventoryPhotoVisionAdapter(resolver);
  });

  describe('input guards', () => {
    it('rejects empty buffer with AiInvalidChatInputError', async () => {
      await expect(
        adapter.read({
          tenantId: 't1',
          buffer: Buffer.alloc(0),
          mimeType: 'image/jpeg',
        }),
      ).rejects.toBeInstanceOf(AiInvalidChatInputError);
    });

    it('rejects oversize buffer (> 10 MiB) with AiInvalidChatInputError', async () => {
      const largeBuffer = Buffer.alloc(11 * 1024 * 1024);
      await expect(
        adapter.read({
          tenantId: 't1',
          buffer: largeBuffer,
          mimeType: 'image/jpeg',
        }),
      ).rejects.toBeInstanceOf(AiInvalidChatInputError);
    });

    it('rejects unsupported mime type with AiInvalidChatInputError', async () => {
      await expect(
        adapter.read({
          tenantId: 't1',
          buffer: Buffer.from('fake'),
          mimeType: 'application/pdf',
        }),
      ).rejects.toBeInstanceOf(AiInvalidChatInputError);
    });
  });

  describe('vision execution and parsing', () => {
    it('successfully parses valid JSON response with usage (confidence 0.9)', async () => {
      mockProvider.vision.mockResolvedValue({
        text: '{"description": "A shiny hammer", "category": "Tools"}',
        provider: 'openai-compatible',
        model: 'gpt-4o',
        usage: { promptTokens: 10, completionTokens: 20 },
      });

      const result = await adapter.read({
        tenantId: 't1',
        buffer: Buffer.from('fake'),
        mimeType: 'image/jpeg',
        filename: 'hammer.jpg',
      });

      expect(resolver.resolve).toHaveBeenCalledWith('t1', 'vision');
      expect(mockProvider.vision).toHaveBeenCalledWith({
        buffer: expect.any(Buffer),
        mimeType: 'image/jpeg',
        filename: 'hammer.jpg',
      });
      expect(result).toEqual({
        fields: { description: 'A shiny hammer', category: 'Tools' },
        confidence: 0.9,
        provider: 'openai-compatible',
        model: 'gpt-4o',
      });
    });

    it('successfully parses markdown fenced JSON without usage (confidence 0.6)', async () => {
      mockProvider.vision.mockResolvedValue({
        text: '```json\n{"category": "Hardware"}\n```',
        provider: 'google',
        model: 'gemini-1.5',
      });

      const result = await adapter.read({
        tenantId: 't1',
        buffer: Buffer.from('fake'),
        mimeType: 'image/png',
      });

      expect(result).toEqual({
        fields: { category: 'Hardware' },
        confidence: 0.6,
        provider: 'google',
        model: 'gemini-1.5',
      });
    });

    it('rejects invalid non-JSON response with AiProviderError', async () => {
      mockProvider.vision.mockResolvedValue({
        text: 'Not JSON at all',
        provider: 'openai-compatible',
        model: 'gpt-4o',
      });

      await expect(
        adapter.read({
          tenantId: 't1',
          buffer: Buffer.from('fake'),
          mimeType: 'image/jpeg',
        }),
      ).rejects.toBeInstanceOf(AiProviderError);
    });

    it('rejects JSON that does not match schema with AiProviderError', async () => {
      mockProvider.vision.mockResolvedValue({
        text: '{"description": "ok", "unexpectedKey": 123}',
        provider: 'openai-compatible',
        model: 'gpt-4o',
      });

      await expect(
        adapter.read({
          tenantId: 't1',
          buffer: Buffer.from('fake'),
          mimeType: 'image/jpeg',
        }),
      ).rejects.toBeInstanceOf(AiProviderError);
    });
  });
});
