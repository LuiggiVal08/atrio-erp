import { Module } from '@nestjs/common';

import { AIGovernanceService } from '../application/ai-governance.service';
import { AIProviderResolver } from '../application/ai-provider.resolver';
import { GetTenantAIConfigUseCase } from '../application/get-tenant-ai-config.use-case';
import { SaveTenantAIConfigUseCase } from '../application/save-tenant-ai-config.use-case';
import { TestTenantAIConfigUseCase } from '../application/test-tenant-ai-config.use-case';
import { AIGovernanceService } from '../application/ai-governance.service';
import { AI_PROVIDER } from '../domain/ai-provider.interface';
import { AI_PROVIDER_REPOSITORY } from '../domain/ai-provider.repository.interface';
import { AIAssistantFlagService } from '../application/ai-assistant-flag.service';
import { GenerateChatCompletionUseCase } from '../application/generate-chat-completion.use-case';
import { AIConfigController } from './ai-config.controller';
import { AIProviderFactory } from './ai-provider.factory';
import { PrismaAIProviderRepository } from './prisma-ai-provider.repository';

@Module({
  controllers: [AIConfigController],
  providers: [
    AIProviderFactory,
    PrismaAIProviderRepository,
    AIGovernanceService,
    {
      provide: AI_PROVIDER_REPOSITORY,
      useExisting: PrismaAIProviderRepository,
    },
    AIProviderResolver,
    GetTenantAIConfigUseCase,
    SaveTenantAIConfigUseCase,
    TestTenantAIConfigUseCase,
    {
      provide: AI_PROVIDER,
      useFactory: (factory: AIProviderFactory) => factory.createProvider(),
      inject: [AIProviderFactory],
    },
    AIAssistantFlagService,
    GenerateChatCompletionUseCase,
  ],
  exports: [AIProviderFactory, AI_PROVIDER, AI_PROVIDER_REPOSITORY, AIProviderResolver, AIAssistantFlagService, GenerateChatCompletionUseCase, AIGovernanceService],
})
export class AIProvidersModule {}
