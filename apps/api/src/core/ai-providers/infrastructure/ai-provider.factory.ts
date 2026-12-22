import { Injectable, Logger } from '@nestjs/common';

import { AIProvider } from '../domain/ai-provider.interface';
import { GoogleProvider } from './providers/google.provider';
import { OpenAICompatibleProvider } from './providers/openai-compatible.provider';

export type AIProviderName = 'openai-compatible' | 'google' | 'vertex';

@Injectable()
export class AIProviderFactory {
  private readonly logger = new Logger(AIProviderFactory.name);
  private instance: AIProvider | null = null;

  createProvider(): AIProvider {
    if (this.instance) {
      return this.instance;
    }

    const providerName = (process.env.AI_PROVIDER as AIProviderName) || 'openai-compatible';

    const config = {
      provider: providerName,
      baseUrl: process.env.AI_VISION_BASE_URL,
      apiKey: process.env.AI_VISION_API_KEY,
      model: process.env.AI_VISION_MODEL,
      projectId: process.env.AI_VERTEX_PROJECT_ID,
      location: process.env.AI_VERTEX_LOCATION,
      credentials: process.env.AI_VERTEX_CREDENTIALS,
    };

    switch (providerName) {
      case 'openai-compatible':
        this.instance = new OpenAICompatibleProvider(config);
        break;
      case 'google':
      case 'vertex':
        this.instance = new GoogleProvider(config);
        break;
      default:
        throw new Error(`Unknown AI provider: ${providerName}`);
    }

    this.logger.log(
      `AI provider initialized: ${providerName} (model: ${config.model ?? 'default'})`,
    );
    return this.instance;
  }

  reset(): void {
    this.instance = null;
  }
}
