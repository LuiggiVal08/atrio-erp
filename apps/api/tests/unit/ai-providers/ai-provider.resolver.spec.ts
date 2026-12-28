import { AIProviderResolver } from '../../../src/core/ai-providers/application/ai-provider.resolver';
import {
  AiCapabilityUnsupportedError,
  AiNotConfiguredError,
} from '../../../src/core/ai-providers/domain/ai-errors';
import {
  AIProvider,
  AIProviderConfig,
} from '../../../src/core/ai-providers/domain/ai-provider.interface';
import { AIProviderRepository } from '../../../src/core/ai-providers/domain/ai-provider.repository.interface';
import { AIProviderFactory } from '../../../src/core/ai-providers/infrastructure/ai-provider.factory';

const AI_ENV_VARS = [
  'AI_PROVIDER',
  'AI_VISION_BASE_URL',
  'AI_VISION_API_KEY',
  'AI_VISION_MODEL',
  'AI_VERTEX_PROJECT_ID',
  'AI_VERTEX_LOCATION',
  'AI_VERTEX_CREDENTIALS',
] as const;

describe('AIProviderResolver', () => {
  const originalEnv: Record<string, string | undefined> = {};

  beforeAll(() => {
    for (const key of AI_ENV_VARS) {
      originalEnv[key] = process.env[key];
    }
  });

  afterAll(() => {
    for (const key of AI_ENV_VARS) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  beforeEach(() => {
    for (const key of AI_ENV_VARS) {
      delete process.env[key];
    }
  });

  const makeRepository = (config: AIProviderConfig | null): AIProviderRepository =>
    ({
      findByTenant: jest.fn().mockResolvedValue(config),
      save: jest.fn(),
    }) as unknown as AIProviderRepository;

  const TENANT_CONFIG: AIProviderConfig = {
    provider: 'openai-compatible',
    enabled: true,
    baseUrl: 'https://tenant-endpoint.example/v1',
    apiKey: 'tenant-key',
    model: 'tenant-model',
  };

  it('does not throw at construction and resolves lazily (boot safety)', async () => {
    process.env.AI_VISION_BASE_URL = 'https://platform-default.example/v1';
    const resolver = new AIProviderResolver(makeRepository(null), new AIProviderFactory());

    const { provider, source } = await resolver.resolveDetailed('tenant-1');

    expect(source).toBe('platform-default');
    expect(provider.config.baseUrl).toBe('https://platform-default.example/v1');
  });

  it('uses the enabled tenant config when present', async () => {
    const repository = makeRepository(TENANT_CONFIG);
    const resolver = new AIProviderResolver(repository, new AIProviderFactory());

    const { provider, source } = await resolver.resolveDetailed('tenant-1');

    expect(source).toBe('tenant');
    expect(provider.config.provider).toBe('openai-compatible');
    expect(provider.config.model).toBe('tenant-model');
    expect(provider.config.apiKey).toBe('tenant-key');
  });

  it('falls back to the platform default when the tenant config is disabled', async () => {
    process.env.AI_VISION_BASE_URL = 'https://platform-default.example/v1';
    const repository = makeRepository({ ...TENANT_CONFIG, enabled: false });
    const resolver = new AIProviderResolver(repository, new AIProviderFactory());

    const { provider, source } = await resolver.resolveDetailed('tenant-1');

    expect(source).toBe('platform-default');
    expect(provider.config.baseUrl).toBe('https://platform-default.example/v1');
  });

  it('falls back to the platform default when the tenant has no config', async () => {
    process.env.AI_VISION_BASE_URL = 'https://platform-default.example/v1';
    const resolver = new AIProviderResolver(makeRepository(null), new AIProviderFactory());

    const { source } = await resolver.resolveDetailed('tenant-1');

    expect(source).toBe('platform-default');
  });

  it('throws AiNotConfiguredError when neither tenant config nor platform default is usable', async () => {
    const resolver = new AIProviderResolver(makeRepository(null), new AIProviderFactory());

    await expect(resolver.resolve('tenant-1')).rejects.toBeInstanceOf(AiNotConfiguredError);
    await expect(resolver.resolve(undefined)).rejects.toBeInstanceOf(AiNotConfiguredError);
  });

  it('throws AiNotConfiguredError when the enabled tenant config is incomplete', async () => {
    const repository = makeRepository({ provider: 'openai-compatible', enabled: true, model: 'm' });
    const resolver = new AIProviderResolver(repository, new AIProviderFactory());

    await expect(resolver.resolve('tenant-1')).rejects.toThrow(AiNotConfiguredError);
  });

  it('caches the provider per tenantId + config hash', async () => {
    const repository = makeRepository(TENANT_CONFIG);
    const resolver = new AIProviderResolver(repository, new AIProviderFactory());

    const first = await resolver.resolve('tenant-1');
    const second = await resolver.resolve('tenant-1');
    expect(second).toBe(first);

    // a changed config produces a fresh provider instance
    repository.findByTenant = jest.fn().mockResolvedValue({ ...TENANT_CONFIG, model: 'new-model' });
    const third = await resolver.resolve('tenant-1');
    expect(third).not.toBe(first);
    expect(third.config.model).toBe('new-model');

    // other tenants get their own instance
    const other = await resolver.resolve('tenant-2');
    expect(other).not.toBe(first);
  });

  it('throws AiCapabilityUnsupportedError for a capability the provider does not declare', async () => {
    process.env.AI_VISION_BASE_URL = 'https://platform-default.example/v1';
    const resolver = new AIProviderResolver(makeRepository(null), new AIProviderFactory());
    const fakeProvider = {
      config: { provider: 'weird-provider' },
    } as unknown as AIProvider;
    resolver['factory'].createProvider = jest.fn().mockReturnValue(fakeProvider);

    await expect(resolver.resolve('tenant-1', 'vision')).rejects.toBeInstanceOf(
      AiCapabilityUnsupportedError,
    );
  });
});
