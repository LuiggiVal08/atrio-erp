import { AIProviderConfig } from './ai-provider.interface';

export interface AIProviderRepository {
  findByTenant(tenantId: string): Promise<AIProviderConfig | null>;
  save(tenantId: string, config: AIProviderConfig): Promise<void>;
}
