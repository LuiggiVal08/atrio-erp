import { AIProviderConfig } from './ai-provider.interface';

export const AI_PROVIDER_REPOSITORY = 'AI_PROVIDER_REPOSITORY';

export interface AIProviderRepository {
  findByTenant(tenantId: string): Promise<AIProviderConfig | null>;
  save(tenantId: string, config: AIProviderConfig): Promise<void>;
}
