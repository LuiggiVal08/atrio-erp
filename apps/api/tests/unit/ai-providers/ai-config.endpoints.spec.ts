import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { validate } from 'class-validator';

import { maskSecret } from '../../../src/common/security/encryption.util';
import { AIProviderResolver } from '../../../src/core/ai-providers/application/ai-provider.resolver';
import { GetTenantAIConfigUseCase } from '../../../src/core/ai-providers/application/get-tenant-ai-config.use-case';
import { SaveTenantAIConfigUseCase } from '../../../src/core/ai-providers/application/save-tenant-ai-config.use-case';
import { TestTenantAIConfigUseCase } from '../../../src/core/ai-providers/application/test-tenant-ai-config.use-case';
import { AiNotConfiguredError } from '../../../src/core/ai-providers/domain/ai-errors';
import { AIProviderConfig } from '../../../src/core/ai-providers/domain/ai-provider.interface';
import { AIProviderRepository } from '../../../src/core/ai-providers/domain/ai-provider.repository.interface';
import { AIConfigController } from '../../../src/core/ai-providers/infrastructure/ai-config.controller';
import { SaveTenantAIConfigDto } from '../../../src/core/ai-providers/infrastructure/dto/ai-config.dto';
import { TenantNotFoundForAIConfigError } from '../../../src/core/ai-providers/infrastructure/prisma-ai-provider.repository';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';
const OTHER_TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7d';

const TENANT_CONFIG: AIProviderConfig = {
  provider: 'openai-compatible',
  enabled: true,
  baseUrl: 'https://tenant.example/v1',
  apiKey: 'sk-1234567890abcdef',
  model: 'tenant-model',
};

describe('AI config endpoints (use-case + controller level)', () => {
  const originalPlatformAdmins = process.env.PLATFORM_ADMIN_EMAILS;

  afterEach(() => {
    if (originalPlatformAdmins === undefined) {
      delete process.env.PLATFORM_ADMIN_EMAILS;
    } else {
      process.env.PLATFORM_ADMIN_EMAILS = originalPlatformAdmins;
    }
  });

  const makeRepository = (config: AIProviderConfig | null): AIProviderRepository =>
    ({
      findByTenant: jest.fn().mockResolvedValue(config),
      save: jest.fn(),
    }) as unknown as AIProviderRepository;

  const makeController = (repository: AIProviderRepository, resolver?: AIProviderResolver) => {
    const getUseCase = new GetTenantAIConfigUseCase(repository);
    const saveUseCase = new SaveTenantAIConfigUseCase(repository);
    const testUseCase = new TestTenantAIConfigUseCase(
      resolver ?? ({ resolveDetailed: jest.fn() } as unknown as AIProviderResolver),
    );
    return new AIConfigController(getUseCase, saveUseCase, testUseCase);
  };

  describe('GET /tenants/:tenantId/ai-config (masking)', () => {
    it('masks secrets and never returns raw key material', async () => {
      const controller = makeController(makeRepository(TENANT_CONFIG));

      const result = await controller.getConfig(TENANT_ID, { effectiveTenantId: TENANT_ID });

      expect(result).toMatchObject({
        configured: true,
        enabled: true,
        provider: 'openai-compatible',
        baseUrl: 'https://tenant.example/v1',
        model: 'tenant-model',
      });
      expect(JSON.stringify(result)).not.toContain('sk-1234567890abcdef');
      expect(result.apiKeySet).toBe(true);
      expect(result.apiKeyMasked).toBe(maskSecret('sk-1234567890abcdef'));
      expect(result.credentialsSet).toBe(false);
    });

    it('returns a disabled/empty view when the tenant has no config', async () => {
      const controller = makeController(makeRepository(null));

      const result = await controller.getConfig(TENANT_ID, { effectiveTenantId: TENANT_ID });

      expect(result).toEqual({
        configured: false,
        enabled: false,
        provider: null,
        baseUrl: null,
        model: null,
        projectId: null,
        location: null,
        apiKeySet: false,
        credentialsSet: false,
        apiKeyMasked: undefined,
        credentialsMasked: undefined,
      });
    });
  });

  describe('tenant access enforcement', () => {
    it('rejects a tenant admin touching another tenant config', async () => {
      const controller = makeController(makeRepository(null));

      await expect(
        controller.getConfig(OTHER_TENANT_ID, {
          effectiveTenantId: TENANT_ID,
          email: 'admin@tenant.com',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows the platform admin to manage any tenant config', async () => {
      process.env.PLATFORM_ADMIN_EMAILS = 'root@atrio.io';
      const controller = makeController(makeRepository(TENANT_CONFIG));

      await expect(
        controller.getConfig(OTHER_TENANT_ID, {
          effectiveTenantId: TENANT_ID,
          email: 'root@atrio.io',
        }),
      ).resolves.toMatchObject({ configured: true });
    });
  });

  describe('PUT /tenants/:tenantId/ai-config', () => {
    it('saves the config and returns the masked view', async () => {
      const repository = makeRepository(null);
      const controller = makeController(repository);

      await controller.updateConfig(
        TENANT_ID,
        {
          enabled: true,
          provider: 'openai-compatible',
          baseUrl: 'https://x.example/v1',
          apiKey: 'sk-new-key-9876',
        },
        { effectiveTenantId: TENANT_ID },
      );

      expect(repository.save).toHaveBeenCalledWith(TENANT_ID, {
        enabled: true,
        provider: 'openai-compatible',
        baseUrl: 'https://x.example/v1',
        apiKey: 'sk-new-key-9876',
      });
    });

    it('maps a missing tenant to NotFoundException', async () => {
      const repository = makeRepository(null);
      repository.save = jest.fn().mockRejectedValue(new TenantNotFoundForAIConfigError(TENANT_ID));
      const controller = makeController(repository);

      await expect(
        controller.updateConfig(
          TENANT_ID,
          { enabled: true, provider: 'google' },
          { effectiveTenantId: TENANT_ID },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('POST /tenants/:tenantId/ai-config/test', () => {
    const makeResolver = (result: Promise<any>): AIProviderResolver =>
      ({ resolveDetailed: jest.fn().mockReturnValue(result) }) as unknown as AIProviderResolver;

    it('returns ok with provider/model details on a successful cheap ping', async () => {
      const provider = {
        chat: jest.fn().mockResolvedValue({
          content: 'pong',
          model: 'tenant-model',
          provider: 'openai-compatible',
        }),
        config: TENANT_CONFIG,
      };
      const resolver = makeResolver(Promise.resolve({ provider, source: 'tenant' }));
      const controller = makeController(makeRepository(null), resolver);

      const result = await controller.testConfig(TENANT_ID, {}, { effectiveTenantId: TENANT_ID });

      expect(result).toMatchObject({
        ok: true,
        source: 'tenant',
        provider: 'openai-compatible',
        model: 'tenant-model',
      });
      expect(provider.chat).toHaveBeenCalledWith(
        expect.objectContaining({ messages: [{ role: 'user', content: 'ping' }], maxTokens: 1 }),
      );
    });

    it('returns ok:false with a not-configured reason when nothing is configured', async () => {
      const resolver = makeResolver(Promise.reject(new AiNotConfiguredError()));
      const controller = makeController(makeRepository(null), resolver);

      const result = await controller.testConfig(TENANT_ID, {}, { effectiveTenantId: TENANT_ID });

      expect(result).toMatchObject({ ok: false, reason: 'not-configured' });
    });

    it('returns ok:false with the provider error message when the ping fails', async () => {
      const provider = { chat: jest.fn().mockRejectedValue(new Error('provider responded 401')) };
      const resolver = makeResolver(Promise.resolve({ provider, source: 'platform-default' }));
      const controller = makeController(makeRepository(null), resolver);

      const result = await controller.testConfig(
        TENANT_ID,
        { capability: 'chat' },
        { effectiveTenantId: TENANT_ID },
      );

      expect(result).toMatchObject({
        ok: false,
        reason: 'provider-error',
        error: 'provider responded 401',
      });
    });
  });

  describe('SaveTenantAIConfigDto validation (provider/model allowlist)', () => {
    it('accepts a supported provider and well-formed model', async () => {
      const dto = new SaveTenantAIConfigDto();
      Object.assign(dto, {
        enabled: true,
        provider: 'openai-compatible',
        model: 'nemotron-3.5-super-vl',
      });
      await expect(validate(dto)).resolves.toHaveLength(0);
    });

    it('rejects unsupported providers and malformed models/baseUrls', async () => {
      const dto = new SaveTenantAIConfigDto();
      Object.assign(dto, {
        enabled: true,
        provider: 'claude',
        model: 'bad model; DROP TABLE',
        baseUrl: 'ftp://x',
      });
      const errors = await validate(dto);
      expect(errors.map((e) => e.property).sort()).toEqual(['baseUrl', 'model', 'provider']);
    });
  });
});
