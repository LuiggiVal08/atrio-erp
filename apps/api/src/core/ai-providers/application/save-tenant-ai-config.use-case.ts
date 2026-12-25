import { Inject, Injectable } from '@nestjs/common';

import { AIProviderConfig } from '../domain/ai-provider.interface';
import {
  AI_PROVIDER_REPOSITORY,
  AIProviderRepository,
} from '../domain/ai-provider.repository.interface';
import { SaveTenantAIConfigDto } from '../infrastructure/dto/ai-config.dto';

@Injectable()
export class SaveTenantAIConfigUseCase {
  constructor(
    @Inject(AI_PROVIDER_REPOSITORY) private readonly repository: AIProviderRepository,
  ) {}

  async execute(tenantId: string, dto: SaveTenantAIConfigDto): Promise<void> {
    const config: AIProviderConfig = {
      provider: dto.provider,
      enabled: dto.enabled,
      ...(dto.baseUrl ? { baseUrl: dto.baseUrl } : {}),
      ...(dto.model ? { model: dto.model } : {}),
      ...(dto.projectId ? { projectId: dto.projectId } : {}),
      ...(dto.location ? { location: dto.location } : {}),
      // undefined keeps the stored secret, '' clears it (handled by the repository).
      ...(dto.apiKey !== undefined ? { apiKey: dto.apiKey } : {}),
      ...(dto.credentials !== undefined ? { credentials: dto.credentials } : {}),
    };
    await this.repository.save(tenantId, config);
  }
}
