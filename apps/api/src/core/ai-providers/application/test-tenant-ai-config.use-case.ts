import { Injectable, Logger } from '@nestjs/common';

import {
  AiCapabilityUnsupportedError,
  AiNotConfiguredError,
  AICapability,
} from '../domain/ai-errors';
import { AIProviderResolver, AIResolutionSource } from './ai-provider.resolver';

export interface TenantAIConfigTestResult {
  ok: boolean;
  source?: AIResolutionSource;
  provider?: string;
  model?: string;
  latencyMs?: number;
  reason?: 'not-configured' | 'unsupported-capability' | 'provider-error';
  error?: string;
}

// 1x1 transparent PNG: minimal image payload for cheap vision pings.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * Performs a cheap chat/vision ping against the provider the tenant would
 * effectively use (enabled BYO config → platform default). Never leaks secrets.
 */
@Injectable()
export class TestTenantAIConfigUseCase {
  private readonly logger = new Logger(TestTenantAIConfigUseCase.name);

  constructor(private readonly resolver: AIProviderResolver) {}

  async execute(
    tenantId: string,
    capability: AICapability = 'chat',
  ): Promise<TenantAIConfigTestResult> {
    let source: AIResolutionSource;
    let provider;
    try {
      const resolution = await this.resolver.resolveDetailed(tenantId, capability);
      source = resolution.source;
      provider = resolution.provider;
    } catch (error) {
      if (error instanceof AiNotConfiguredError) {
        return { ok: false, reason: 'not-configured', error: error.message };
      }
      if (error instanceof AiCapabilityUnsupportedError) {
        return { ok: false, reason: 'unsupported-capability', error: error.message };
      }
      throw error;
    }

    const startedAt = Date.now();
    try {
      if (capability === 'vision') {
        const result = await provider.vision({
          buffer: TINY_PNG,
          mimeType: 'image/png',
          filename: 'ping.png',
        });
        return {
          ok: true,
          source,
          provider: result.provider,
          model: result.model,
          latencyMs: Date.now() - startedAt,
        };
      }
      const result = await provider.chat({
        messages: [{ role: 'user', content: 'ping' }],
        maxTokens: 1,
      });
      return {
        ok: true,
        source,
        provider: result.provider,
        model: result.model,
        latencyMs: Date.now() - startedAt,
      };
    } catch (error) {
      const message = (error as Error).message?.slice(0, 300) ?? 'Unknown provider error';
      this.logger.warn(`AI config test ping failed for tenant ${tenantId}: ${message}`);
      return { ok: false, source, reason: 'provider-error', error: message };
    }
  }
}
