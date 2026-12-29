import { Module } from '@nestjs/common';

import { MetricsModule } from '@/common/metrics/metrics.module';

import { AIGovernanceService } from '../application/ai-governance.service';
import { AIProviderResolver } from '../application/ai-provider.resolver';
import { GetTenantAIConfigUseCase } from '../application/get-tenant-ai-config.use-case';
import { SaveTenantAIConfigUseCase } from '../application/save-tenant-ai-config.use-case';
import { TestTenantAIConfigUseCase } from '../application/test-tenant-ai-config.use-case';
import { AI_PROVIDER } from '../domain/ai-provider.interface';
import { AI_PROVIDER_REPOSITORY } from '../domain/ai-provider.repository.interface';
import { AIConfigController } from './ai-config.controller';
import { AIProviderFactory } from './ai-provider.factory';
import { PrismaAIProviderRepository } from './prisma-ai-provider.repository';

@Module({
  imports: [MetricsModule],
  controllers: [AIConfigController],
  providers: [
    AIProviderFactory,
    PrismaAIProviderRepository,
    {
      provide: AI_PROVIDER_REPOSITORY,
      useExisting: PrismaAIProviderRepository,
    },
    AIProviderResolver,
    AIGovernanceService,
    GetTenantAIConfigUseCase,
    SaveTenantAIConfigUseCase,
    TestTenantAIConfigUseCase,
    {
      provide: AI_PROVIDER,
      useFactory: (factory: AIProviderFactory) => factory.createProvider(),
      inject: [AIProviderFactory],
    },
  ],
  exports: [
    AIProviderFactory,
    AI_PROVIDER,
    AI_PROVIDER_REPOSITORY,
    AIProviderResolver,
    AIGovernanceService,
  ],
})
export class AIProvidersModule {}
