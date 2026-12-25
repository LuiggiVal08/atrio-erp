import { Inject, Injectable } from '@nestjs/common';

import { maskSecret } from '@/common/security/encryption.util';

import {
  AI_PROVIDER_REPOSITORY,
  AIProviderRepository,
} from '../domain/ai-provider.repository.interface';

/** Masked tenant AI config view — never contains raw secret material. */
export interface TenantAIConfigView {
  configured: boolean;
  enabled: boolean;
  provider: string | null;
  baseUrl: string | null;
  model: string | null;
  projectId: string | null;
  location: string | null;
  apiKeySet: boolean;
  credentialsSet: boolean;
  apiKeyMasked?: string;
  credentialsMasked?: string;
}

const EMPTY_VIEW: TenantAIConfigView = {
  configured: false,
  enabled: false,
  provider: null,
  baseUrl: null,
  model: null,
  projectId: null,
  location: null,
  apiKeySet: false,
  credentialsSet: false,
};

@Injectable()
export class GetTenantAIConfigUseCase {
  constructor(
    @Inject(AI_PROVIDER_REPOSITORY) private readonly repository: AIProviderRepository,
  ) {}

  async execute(tenantId: string): Promise<TenantAIConfigView> {
    const config = await this.repository.findByTenant(tenantId);
    if (!config) {
      return { ...EMPTY_VIEW };
    }
    return {
      configured: true,
      enabled: config.enabled ?? true,
      provider: config.provider,
      baseUrl: config.baseUrl ?? null,
      model: config.model ?? null,
      projectId: config.projectId ?? null,
      location: config.location ?? null,
      apiKeySet: Boolean(config.apiKey),
      credentialsSet: Boolean(config.credentials),
      apiKeyMasked: maskSecret(config.apiKey),
      credentialsMasked: maskSecret(config.credentials),
    };
  }
}
