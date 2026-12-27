import { Test, TestingModule } from '@nestjs/testing';
import { AIProviderResolver } from '@/core/ai-providers/application/ai-provider.resolver';
import { AIGovernanceService } from '@/core/ai-providers/application/ai-governance.service';
import { AI_PROVIDER_REPOSITORY } from '@/core/ai-providers/domain/ai-provider.repository.interface';
import { AIProviderFactory } from '@/core/ai-providers/infrastructure/ai-provider.factory';
import { AiGlobalDisabledError, AiRateLimitError } from '@/core/ai-providers/domain/ai-errors';

describe('AIProviderResolver Governance Integration', () => {
  let resolver: AIProviderResolver;
  let governance: AIGovernanceService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AIProviderResolver,
        AIGovernanceService,
        {
          provide: AI_PROVIDER_REPOSITORY,
          useValue: { findByTenant: jest.fn() },
        },
        {
          provide: AIProviderFactory,
          useValue: { createProvider: jest.fn() },
        },
      ],
    }).compile();

    resolver = module.get<AIProviderResolver>(AIProviderResolver);
    governance = module.get<AIGovernanceService>(AIGovernanceService);
  });

  it('rejects with AiGlobalDisabledError before repository calls when kill-switch is active', async () => {
    const originalEnv = process.env.AI_GLOBAL_ENABLED;
    process.env.AI_GLOBAL_ENABLED = 'false';
    try {
      await expect(resolver.resolve('tenant-1', 'chat')).rejects.toThrow(AiGlobalDisabledError);
    } finally {
      process.env.AI_GLOBAL_ENABLED = originalEnv;
    }
  });

  it('rejects with AiRateLimitError when tenant quota is exceeded', async () => {
    const originalLimit = process.env.AI_TENANT_MINUTE_LIMIT;
    process.env.AI_TENANT_MINUTE_LIMIT = '1';
    try {
      jest.spyOn(resolver['repository'], 'findByTenant').mockResolvedValue(null);
      jest.spyOn(resolver['factory'], 'createProvider').mockReturnValue({
        config: { provider: 'openai-compatible', baseUrl: 'https://api.openai.com/v1', apiKey: 'test' },
        chat: jest.fn().mockResolvedValue({ content: 'ok', model: 'test', provider: 'openai-compatible' }),
        vision: jest.fn(),
      } as any);

      await expect(resolver.resolve('tenant-rate', 'chat')).resolves.toBeDefined();
      await expect(resolver.resolve('tenant-rate', 'chat')).rejects.toThrow(AiRateLimitError);
    } finally {
      process.env.AI_TENANT_MINUTE_LIMIT = originalLimit;
    }
  });
});
