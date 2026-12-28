import { AIProviderFactory } from '../../../src/core/ai-providers/infrastructure/ai-provider.factory';
import { GoogleProvider } from '../../../src/core/ai-providers/infrastructure/providers/google.provider';
import { OpenAICompatibleProvider } from '../../../src/core/ai-providers/infrastructure/providers/openai-compatible.provider';

const AI_ENV_VARS = [
  'AI_PROVIDER',
  'AI_VISION_BASE_URL',
  'AI_VISION_API_KEY',
  'AI_VISION_MODEL',
  'AI_VERTEX_PROJECT_ID',
  'AI_VERTEX_LOCATION',
  'AI_VERTEX_CREDENTIALS',
] as const;

describe('AIProviderFactory', () => {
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

  it('does not throw at creation when AI env vars are missing (boot safety)', () => {
    const factory = new AIProviderFactory();

    expect(() => factory.createProvider()).not.toThrow();

    const provider = factory.createProvider();
    expect(provider.config.provider).toBe('openai-compatible');
  });

  it('falls back to openai-compatible when AI_PROVIDER is empty', () => {
    process.env.AI_PROVIDER = '';
    const factory = new AIProviderFactory();

    expect(() => factory.createProvider()).not.toThrow();
    expect(factory.createProvider().config.provider).toBe('openai-compatible');
  });

  it('does not throw at creation for google/vertex without credentials', () => {
    process.env.AI_PROVIDER = 'google';
    const googleFactory = new AIProviderFactory();
    expect(() => googleFactory.createProvider()).not.toThrow();
    expect(googleFactory.createProvider()).toBeInstanceOf(GoogleProvider);

    process.env.AI_PROVIDER = 'vertex';
    const vertexFactory = new AIProviderFactory();
    expect(() => vertexFactory.createProvider()).not.toThrow();
    expect(vertexFactory.createProvider()).toBeInstanceOf(GoogleProvider);
  });

  it('throws at creation only for an unknown provider name', () => {
    process.env.AI_PROVIDER = 'bogus';
    const factory = new AIProviderFactory();

    expect(() => factory.createProvider()).toThrow(/Unknown AI provider: bogus/);
  });

  it('lazily caches the instance and rebuilds after reset()', () => {
    const factory = new AIProviderFactory();

    const first = factory.createProvider();
    expect(factory.createProvider()).toBe(first);

    factory.reset();
    expect(factory.createProvider()).not.toBe(first);
  });

  it('returns a provider that fails with a controlled error on use when unconfigured', async () => {
    const factory = new AIProviderFactory();
    const provider = factory.createProvider();
    expect(provider).toBeInstanceOf(OpenAICompatibleProvider);

    await expect(provider.chat({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toThrow(
      'AI_VISION_BASE_URL is not configured for openai-compatible provider',
    );

    await expect(provider.vision(visionInput)).rejects.toThrow(
      'AI_VISION_BASE_URL is not configured for openai-compatible provider',
    );
  });
});
