import { Injectable, Logger } from '@nestjs/common';

import { decryptSecret, encryptSecret } from '@/common/security/encryption.util';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { AiProviderError } from '../domain/ai-errors';
import { AIProviderConfig } from '../domain/ai-provider.interface';
import { AIProviderRepository } from '../domain/ai-provider.repository.interface';

export class TenantNotFoundForAIConfigError extends Error {
  constructor(tenantId: string) {
    super(`Tenant ${tenantId} not found`);
    this.name = 'TenantNotFoundForAIConfigError';
  }
}

/** Key inside `Tenant.settings` that holds the tenant BYO AI provider config. */
export const TENANT_AI_SETTINGS_KEY = 'aiProvider';

/**
 * Stored shape under `Tenant.settings.aiProvider` (JSON, no new table):
 * ```
 * {
 *   "enabled": true,
 *   "provider": "openai-compatible" | "google" | "vertex",
 *   "baseUrl"?: string, "model"?: string, "projectId"?: string, "location"?: string,
 *   "apiKeyEnc"?: string,      // AES-256-GCM payload (enc_v1.iv.tag.ciphertext)
 *   "credentialsEnc"?: string, // AES-256-GCM payload (Vertex service account)
 *   "updatedAt"?: string
 * }
 * ```
 * Secrets are never stored in plain text; they are decrypted only in memory at resolve time.
 */
interface StoredTenantAIConfig {
  enabled: boolean;
  provider: string;
  baseUrl?: string;
  model?: string;
  projectId?: string;
  location?: string;
  apiKeyEnc?: string;
  credentialsEnc?: string;
  updatedAt?: string;
}

function readStoredConfig(settings: unknown): StoredTenantAIConfig | null {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return null;
  }
  const raw = (settings as Record<string, unknown>)[TENANT_AI_SETTINGS_KEY];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.provider !== 'string' || !candidate.provider) {
    return null;
  }
  const asOptionalString = (value: unknown): string | undefined =>
    typeof value === 'string' && value ? value : undefined;
  return {
    enabled: candidate.enabled !== false,
    provider: candidate.provider,
    baseUrl: asOptionalString(candidate.baseUrl),
    model: asOptionalString(candidate.model),
    projectId: asOptionalString(candidate.projectId),
    location: asOptionalString(candidate.location),
    apiKeyEnc: asOptionalString(candidate.apiKeyEnc),
    credentialsEnc: asOptionalString(candidate.credentialsEnc),
    updatedAt: asOptionalString(candidate.updatedAt),
  };
}

@Injectable()
export class PrismaAIProviderRepository implements AIProviderRepository {
  private readonly logger = new Logger(PrismaAIProviderRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async findByTenant(tenantId: string): Promise<AIProviderConfig | null> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });
    const stored = readStoredConfig(tenant?.settings);
    if (!stored) {
      return null;
    }

    const config: AIProviderConfig = {
      provider: stored.provider as AIProviderConfig['provider'],
      enabled: stored.enabled,
      baseUrl: stored.baseUrl,
      model: stored.model,
      projectId: stored.projectId,
      location: stored.location,
    };

    try {
      if (stored.apiKeyEnc) {
        config.apiKey = decryptSecret(stored.apiKeyEnc);
      }
      if (stored.credentialsEnc) {
        config.credentials = decryptSecret(stored.credentialsEnc);
      }
    } catch (error) {
      const message = `Stored AI credentials for tenant ${tenantId} cannot be decrypted: ${
        (error as Error).message
      }`;
      this.logger.error(message);
      throw new AiProviderError(message);
    }

    return config;
  }

  async save(tenantId: string, config: AIProviderConfig): Promise<void> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });
    if (!tenant) {
      throw new TenantNotFoundForAIConfigError(tenantId);
    }

    const settings = (tenant.settings ?? {}) as Record<string, unknown>;
    const current = readStoredConfig(settings);

    const stored: StoredTenantAIConfig = {
      enabled: config.enabled ?? true,
      provider: config.provider,
      ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
      ...(config.model ? { model: config.model } : {}),
      ...(config.projectId ? { projectId: config.projectId } : {}),
      ...(config.location ? { location: config.location } : {}),
      updatedAt: new Date().toISOString(),
    };

    // Secret update semantics: omitted (undefined) keeps the stored secret; empty string clears it.
    stored.apiKeyEnc = this.mergeSecret({
      incoming: config.apiKey,
      currentEnc: current?.apiKeyEnc,
    });
    stored.credentialsEnc = this.mergeSecret({
      incoming: config.credentials,
      currentEnc: current?.credentialsEnc,
    });

    await this.prisma.tenant.update({
      where: { id: tenantId },
      // Replace only settings.aiProvider; preserve every other settings key.
      data: { settings: { ...settings, [TENANT_AI_SETTINGS_KEY]: stored } as any },
    });
    this.logger.log(`AI provider config saved for tenant ${tenantId}`);
  }

  private mergeSecret(options: {
    incoming: string | undefined;
    currentEnc: string | undefined;
  }): string | undefined {
    const { incoming, currentEnc } = options;
    if (incoming !== undefined) {
      return incoming === '' ? undefined : encryptSecret(incoming);
    }
    return currentEnc;
  }
}
