import { Injectable, Logger } from '@nestjs/common';

import { AIProvider, AIProviderConfig } from '../domain/ai-provider.interface';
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

    const config = this.readEnvConfig();
    this.instance = this.createProviderFromConfig(config);

    this.logger.log(
      `AI provider initialized: ${config.provider} (model: ${config.model ?? 'default'})`,
    );
    return this.instance;
  }

  /** Builds a provider from an explicit config (e.g. tenant BYO) without touching the env singleton cache. */
  createProviderFromConfig(config: AIProviderConfig): AIProvider {
    switch (config.provider) {
      case 'openai-compatible':
        return new OpenAICompatibleProvider(config);
      case 'google':
      case 'vertex':
        return new GoogleProvider(config);
      default:
        throw new Error(`Unknown AI provider: ${config.provider}`);
    }
  }

  private readEnvConfig(): AIProviderConfig {
    const providerName = (process.env.AI_PROVIDER as AIProviderName) || 'openai-compatible';
    return {
      provider: providerName,
      baseUrl: process.env.AI_VISION_BASE_URL,
      apiKey: process.env.AI_VISION_API_KEY,
      model: process.env.AI_VISION_MODEL,
      projectId: process.env.AI_VERTEX_PROJECT_ID,
      location: process.env.AI_VERTEX_LOCATION,
      credentials: process.env.AI_VERTEX_CREDENTIALS,
    };
  }

  reset(): void {
    this.instance = null;
  }
}
