import { GoogleProvider } from '../../../src/core/ai-providers/infrastructure/providers/google.provider';

const AI_ENV_VARS = [
  'AI_PROVIDER',
  'AI_VISION_BASE_URL',
  'AI_VISION_API_KEY',
  'AI_VISION_MODEL',
  'AI_VERTEX_PROJECT_ID',
  'AI_VERTEX_LOCATION',
  'AI_VERTEX_CREDENTIALS',
] as const;

describe('GoogleProvider', () => {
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
    expect(() => new GoogleProvider({ provider: 'google' })).not.toThrow();
  });

  it('rejects chat() with a controlled error when apiKey and credentials are missing', async () => {
    const provider = new GoogleProvider({ provider: 'google' });

    await expect(
      provider.chat({ messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toThrow('AI_VISION_API_KEY or AI_VERTEX_CREDENTIALS is not configured for google provider');
  });

  it('rejects vision() with a controlled error when apiKey and credentials are missing', async () => {
    const provider = new GoogleProvider({ provider: 'google' });

    await expect(provider.vision(visionInput)).rejects.toThrow(
      'AI_VISION_API_KEY or AI_VERTEX_CREDENTIALS is not configured for google provider',
    );
  });

  it('is considered configured with an apiKey present', () => {
    const provider = new GoogleProvider({ provider: 'google', apiKey: 'test-key' });

    expect(provider.config.apiKey).toBe('test-key');
  });
});
