import { decryptSecret, encryptSecret } from '../../../src/common/security/encryption.util';
import { AiProviderError } from '../../../src/core/ai-providers/domain/ai-errors';
import { AIProviderConfig } from '../../../src/core/ai-providers/domain/ai-provider.interface';
import { PrismaAIProviderRepository } from '../../../src/core/ai-providers/infrastructure/prisma-ai-provider.repository';
import { PrismaService } from '../../../src/infrastructure/database/prisma.service';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';

describe('PrismaAIProviderRepository', () => {
  const originalKey = process.env.APP_ENCRYPTION_KEY;

  beforeAll(() => {
    process.env.APP_ENCRYPTION_KEY = 'a'.repeat(64);
  });

  afterAll(() => {
    if (originalKey === undefined) {
      delete process.env.APP_ENCRYPTION_KEY;
    } else {
      process.env.APP_ENCRYPTION_KEY = originalKey;
    }
  });

  const makePrisma = (settings: unknown) => {
    const tenantFindUnique = jest.fn().mockResolvedValue({ id: TENANT_ID, settings });
    const tenantUpdate = jest.fn().mockResolvedValue({ id: TENANT_ID });
    return {
      prisma: {
        tenant: { findUnique: tenantFindUnique, update: tenantUpdate },
      } as unknown as PrismaService,
      tenantFindUnique,
      tenantUpdate,
    };
  };

  it('returns null when the tenant has no aiProvider settings', async () => {
    const { prisma } = makePrisma({ exchangeRates: { foo: 1 } });
    const repository = new PrismaAIProviderRepository(prisma);

    await expect(repository.findByTenant(TENANT_ID)).resolves.toBeNull();
  });

  it('returns null for malformed aiProvider settings', async () => {
    const { prisma } = makePrisma({ aiProvider: 'not-an-object' });
    const repository = new PrismaAIProviderRepository(prisma);

    await expect(repository.findByTenant(TENANT_ID)).resolves.toBeNull();
  });

  it('reads the stored config and decrypts secrets in memory', async () => {
    const { prisma } = makePrisma({
      aiProvider: {
        enabled: true,
        provider: 'openai-compatible',
        baseUrl: 'https://tenant.example/v1',
        model: 'tenant-model',
        apiKeyEnc: encryptSecret('sk-live-tenant'),
      },
    });
    const repository = new PrismaAIProviderRepository(prisma);

    const config = await repository.findByTenant(TENANT_ID);

    expect(config).toEqual({
      provider: 'openai-compatible',
      enabled: true,
      baseUrl: 'https://tenant.example/v1',
      model: 'tenant-model',
      apiKey: 'sk-live-tenant',
    });
  });

  it('throws AiProviderError when stored secrets cannot be decrypted', async () => {
    const { prisma } = makePrisma({
      aiProvider: { enabled: true, provider: 'google', apiKeyEnc: 'enc_v1.broken.payload.here' },
    });
    const repository = new PrismaAIProviderRepository(prisma);

    await expect(repository.findByTenant(TENANT_ID)).rejects.toBeInstanceOf(AiProviderError);
  });

  it('saves non-secret fields in plain JSON and encrypts secrets, preserving other settings keys', async () => {
    const { prisma, tenantUpdate } = makePrisma({
      exchangeRates: { foo: 1 },
      aiProvider: { enabled: false, provider: 'google', apiKeyEnc: encryptSecret('old') },
    });
    const repository = new PrismaAIProviderRepository(prisma);

    const config: AIProviderConfig = {
      provider: 'openai-compatible',
      enabled: true,
      baseUrl: 'https://tenant.example/v1',
      model: 'tenant-model',
      apiKey: 'sk-new-secret',
    };
    await repository.save(TENANT_ID, config);

    expect(tenantUpdate).toHaveBeenCalledTimes(1);
    const data = tenantUpdate.mock.calls[0][0].data;
    const settings = data.settings as Record<string, any>;
    // other settings keys are preserved
    expect(settings.exchangeRates).toEqual({ foo: 1 });

    const stored = settings.aiProvider;
    expect(stored.enabled).toBe(true);
    expect(stored.provider).toBe('openai-compatible');
    expect(stored.baseUrl).toBe('https://tenant.example/v1');
    expect(stored.model).toBe('tenant-model');
    // secrets only stored encrypted, never plain
    expect(JSON.stringify(stored)).not.toContain('sk-new-secret');
    expect(decryptSecret(stored.apiKeyEnc)).toBe('sk-new-secret');
    // old apiKeyEnc replaced
    expect(decryptSecret(stored.apiKeyEnc)).not.toBe('old');
  });

  it('keeps the previous encrypted secret when the update omits it, and clears it on empty string', async () => {
    const existingEnc = encryptSecret('keep-me');
    const { prisma, tenantUpdate } = makePrisma({
      aiProvider: { enabled: true, provider: 'vertex', apiKeyEnc: existingEnc },
    });
    const repository = new PrismaAIProviderRepository(prisma);

    await repository.save(TENANT_ID, { provider: 'vertex', enabled: true, model: 'gemini' });
    let stored = tenantUpdate.mock.calls[0][0].data.settings.aiProvider;
    expect(stored.apiKeyEnc).toBe(existingEnc);

    await repository.save(TENANT_ID, { provider: 'vertex', enabled: true, apiKey: '' });
    stored = tenantUpdate.mock.calls[1][0].data.settings.aiProvider;
    expect(stored.apiKeyEnc).toBeUndefined();
  });

  it('throws a typed error when saving for a missing tenant', async () => {
    const prisma = {
      tenant: { findUnique: jest.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const repository = new PrismaAIProviderRepository(prisma);

    await expect(repository.save(TENANT_ID, { provider: 'google' })).rejects.toThrow(
      /Tenant .* not found/,
    );
  });

  it('throws a clear error when saving secrets without APP_ENCRYPTION_KEY', async () => {
    delete process.env.APP_ENCRYPTION_KEY;
    const { prisma } = makePrisma(null);
    const repository = new PrismaAIProviderRepository(prisma);

    await expect(
      repository.save(TENANT_ID, { provider: 'google', apiKey: 'sk-x' }),
    ).rejects.toThrow(/APP_ENCRYPTION_KEY is not configured/);
  });
});
