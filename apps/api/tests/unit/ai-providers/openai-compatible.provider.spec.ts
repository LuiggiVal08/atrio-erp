import { OpenAICompatibleProvider } from '../../../src/core/ai-providers/infrastructure/providers/openai-compatible.provider';

const AI_ENV_VARS = [
  'AI_PROVIDER',
  'AI_VISION_BASE_URL',
  'AI_VISION_API_KEY',
  'AI_VISION_MODEL',
] as const;

describe('OpenAICompatibleProvider', () => {
  const originalEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of AI_ENV_VARS) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of AI_ENV_VARS) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  const visionInput = {
    buffer: Buffer.from('%PDF'),
    mimeType: 'application/pdf',
    filename: 'factura.pdf',
  };

  it('can be constructed without any configuration (no boot throw)', () => {
    expect(() => new OpenAICompatibleProvider({ provider: 'openai-compatible' })).not.toThrow();
  });

  it('rejects chat() with a controlled error when baseUrl is missing', async () => {
    const provider = new OpenAICompatibleProvider({ provider: 'openai-compatible' });

    await expect(
      provider.chat({ messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toThrow('AI_VISION_BASE_URL is not configured for openai-compatible provider');
  });

  it('rejects vision() with a controlled error when baseUrl is missing', async () => {
    const provider = new OpenAICompatibleProvider({ provider: 'openai-compatible' });

    await expect(provider.vision(visionInput)).rejects.toThrow(
      'AI_VISION_BASE_URL is not configured for openai-compatible provider',
    );
  });
});
