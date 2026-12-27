import { Module } from '@nestjs/common';

import { AI_PROVIDER } from '../domain/ai-provider.interface';
import { AI_PROVIDER_REPOSITORY } from '../domain/ai-provider.repository.interface';
import { AIProviderResolver } from '../application/ai-provider.resolver';
import { AIGovernanceService } from '../application/ai-governance.service';
import { GenerateChatCompletionUseCase } from '../application/generate-chat-completion.use-case';
import { GetTenantAIConfigUseCase } from '../application/get-tenant-ai-config.use-case';
import { SaveTenantAIConfigUseCase } from '../application/save-tenant-ai-config.use-case';
import { TestTenantAIConfigUseCase } from '../application/test-tenant-ai-config.use-case';
import { AIAssistantFlagService } from '../application/ai-assistant-flag.service';
import { AIProviderFactory } from './ai-provider.factory';
import { PrismaAIProviderRepository } from './prisma-ai-provider.repository';
import { AIChatController } from './ai-chat.controller';
import { AIConfigController } from './ai-config.controller';

@Module({
  controllers: [AIConfigController, AIChatController],
  providers: [
    AIProviderFactory,
    PrismaAIProviderRepository,
    {
      provide: AI_PROVIDER_REPOSITORY,
      useExisting: PrismaAIProviderRepository,
    },
    AIProviderResolver,
    AIGovernanceService,
    GenerateChatCompletionUseCase,
    GetTenantAIConfigUseCase,
    SaveTenantAIConfigUseCase,
    TestTenantAIConfigUseCase,
    AIAssistantFlagService,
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
    GenerateChatCompletionUseCase,
    AIAssistantFlagService,
  ],
})
export class AIProvidersModule {}
