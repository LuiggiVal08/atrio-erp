import * as crypto from 'crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  AiCapabilityUnsupportedError,
  AiNotConfiguredError,
  AICapability,
} from '../domain/ai-errors';
import {
  AIProvider,
  AIProviderConfig,
  isAIProviderConfigured,
} from '../domain/ai-provider.interface';
import {
  AI_PROVIDER_REPOSITORY,
  AIProviderRepository,
} from '../domain/ai-provider.repository.interface';
import { AIProviderFactory } from '../infrastructure/ai-provider.factory';
import { AIGovernanceService } from './ai-governance.service';

export type AIResolutionSource = 'tenant' | 'platform-default';

export interface AIResolution {
  provider: AIProvider;
  source: AIResolutionSource;
}

const PROVIDER_CAPABILITIES: Record<string, AICapability[]> = {
  'openai-compatible': ['chat', 'vision'],
  google: ['chat', 'vision'],
  vertex: ['chat', 'vision'],
};

/**
 * Resolves the AI provider to use for a tenant (or the platform default).
 *
 * Resolution order per plan: enabled tenant BYO config (`Tenant.settings.aiProvider`)
 * → platform default from env → typed `AiNotConfiguredError`. Lazy and cache-backed
 * (per `tenantId + hash(config)`); application boot never fails because AI keys are missing.
 */
@Injectable()
export class AIProviderResolver {
  private readonly logger = new Logger(AIProviderResolver.name);
  private readonly cache = new Map<string, AIProvider>();

  constructor(
    @Inject(AI_PROVIDER_REPOSITORY) private readonly repository: AIProviderRepository,
    private readonly factory: AIProviderFactory,
    private readonly governance: AIGovernanceService = new AIGovernanceService(),
  ) {}

  async resolve(tenantId?: string | null, capability: AICapability = 'chat'): Promise<AIProvider> {
    return (await this.resolveDetailed(tenantId, capability)).provider;
  }

  async resolveDetailed(
    tenantId?: string | null,
    capability: AICapability = 'chat',
  ): Promise<AIResolution> {
    this.governance.assertAllowed(tenantId ?? '');
    if (tenantId) {
      const tenantConfig = await this.repository.findByTenant(tenantId);
      if (tenantConfig && tenantConfig.enabled !== false) {
        const provider = this.buildTenantProvider(tenantId, tenantConfig);
        this.assertCapability(provider, capability, tenantId);
        if (!isAIProviderConfigured(provider.config)) {
          throw new AiNotConfiguredError(
            `Tenant AI provider is enabled but incomplete for tenant ${tenantId}`,
          );
        }
        return { provider, source: 'tenant' };
      }
    }

    const platformProvider = this.factory.createProvider();
    this.assertCapability(platformProvider, capability, tenantId ?? undefined);
    if (!isAIProviderConfigured(platformProvider.config)) {
      throw new AiNotConfiguredError();
    }
    return { provider: platformProvider, source: 'platform-default' };
  }

  private buildTenantProvider(tenantId: string, config: AIProviderConfig): AIProvider {
    const key = `${tenantId}:${crypto.createHash('sha256').update(JSON.stringify(config)).digest('hex')}`;
    const cached = this.cache.get(key);
    if (cached) {
      return cached;
    }
    const provider = this.factory.createProviderFromConfig(config);
    // Keep at most one provider per tenant: drop stale entries from previous config versions.
    for (const existingKey of this.cache.keys()) {
      if (existingKey.startsWith(`${tenantId}:`)) {
        this.cache.delete(existingKey);
      }
    }
    this.cache.set(key, provider);
    this.logger.log(`AI provider resolved from tenant config for tenant ${tenantId}`);
    return provider;
  }

  private assertCapability(
    provider: AIProvider,
    capability: AICapability,
    tenantId?: string,
  ): void {
    const supported = PROVIDER_CAPABILITIES[provider.config.provider];
    if (!supported || !supported.includes(capability)) {
      throw new AiCapabilityUnsupportedError(provider.config.provider, capability, tenantId);
    }
  }
}
