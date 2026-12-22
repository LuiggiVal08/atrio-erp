import { Global, Module } from '@nestjs/common';

import { AI_PROVIDER } from '../domain/ai-provider.interface';
import { AIProviderFactory } from './ai-provider.factory';

@Global()
@Module({
  providers: [
    AIProviderFactory,
    {
      provide: AI_PROVIDER,
      useFactory: (factory: AIProviderFactory) => factory.createProvider(),
      inject: [AIProviderFactory],
    },
  ],
  exports: [AIProviderFactory, AI_PROVIDER],
})
export class AIProvidersModule {}
