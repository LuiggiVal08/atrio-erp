import { Injectable, Optional } from '@nestjs/common';

import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';

import { AiInvalidChatInputError } from '../domain/ai-errors';
import { AIMessage, AIChatResult } from '../domain/ai-provider.interface';
import { AIProviderResolver } from './ai-provider.resolver';
import {
  DEFAULT_PROMPT_TEMPLATE_KEY,
  getPromptTemplate,
  PromptTemplate,
} from './prompt-templates/prompt-templates';

const MAX_MESSAGES = 32;
const MAX_MESSAGE_CHARS = 16_000;
const MIN_TEMPERATURE = 0;
const MAX_TEMPERATURE = 2;
const MIN_TOKENS = 1;
const MAX_TOKENS = 4096;
const DEFAULT_TEMPERATURE = 0.2;
const DEFAULT_MAX_TOKENS = 1024;

const VALID_ROLES = new Set<AIMessage['role']>(['system', 'user', 'assistant']);

export interface GenerateChatCompletionCommand {
  /** Full conversation (preferred); the template system message is always prepended. */
  messages?: AIMessage[];
  /** Single-turn shorthand; mutually exclusive with `messages`. */
  prompt?: string;
  /** Defaults to `generic-assistant`. */
  templateKey?: string;
  /** Pins a template version; omit for the latest. */
  templateVersion?: number;
  temperature?: number;
  maxTokens?: number;
}

export interface GenerateChatCompletionResult {
  content: string;
  model: string;
  provider: string;
  usage?: AIChatResult['usage'];
  templateKey: string;
  templateVersion: number;
}

/**
 * Non-streaming chat completion against the effective provider for a tenant
 * (enabled BYO config → platform default). Applies a versioned prompt template,
 * enforces input bounds and never returns provider config/secrets.
 */
@Injectable()
export class GenerateChatCompletionUseCase {
  constructor(
    private readonly resolver: AIProviderResolver,
    @Optional() private readonly metrics?: BusinessMetricsService,
  ) {}

  async execute(
    tenantId: string,
    input: GenerateChatCompletionCommand,
  ): Promise<GenerateChatCompletionResult> {
    const template = getPromptTemplate(
      input.templateKey ?? DEFAULT_PROMPT_TEMPLATE_KEY,
      input.templateVersion,
    );
    if (!template) {
      throw new AiInvalidChatInputError(
        `Unknown AI prompt template "${input.templateKey ?? DEFAULT_PROMPT_TEMPLATE_KEY}"` +
          (input.templateVersion !== undefined ? ` at version ${input.templateVersion}` : ''),
      );
    }

    const messages = this.buildMessages(template, input);
    const temperature = clamp(
      input.temperature ?? template.temperature ?? DEFAULT_TEMPERATURE,
      MIN_TEMPERATURE,
      MAX_TEMPERATURE,
    );
    const maxTokens = Math.round(
      clamp(input.maxTokens ?? template.maxTokens ?? DEFAULT_MAX_TOKENS, MIN_TOKENS, MAX_TOKENS),
    );

    const provider = await this.resolver.resolve(tenantId, 'chat');
    const result = await provider.chat({ messages, temperature, maxTokens, stream: false });
    this.metrics?.observeAITokens(tenantId, result.usage);

    return {
      content: result.content,
      model: result.model,
      provider: result.provider,
      ...(result.usage ? { usage: result.usage } : {}),
      templateKey: template.key,
      templateVersion: template.version,
    };
  }

  private buildMessages(
    template: PromptTemplate,
    input: GenerateChatCompletionCommand,
  ): AIMessage[] {
    const conversation: AIMessage[] = [];

    if (input.messages?.length) {
      if (input.messages.length > MAX_MESSAGES) {
        throw new AiInvalidChatInputError(
          `AI chat accepts at most ${MAX_MESSAGES} messages (got ${input.messages.length})`,
        );
      }
      for (const message of input.messages) {
        this.assertValidMessage(message);
        conversation.push({ role: message.role, content: message.content });
      }
    } else if (typeof input.prompt === 'string' && input.prompt.length > 0) {
      this.assertContentLength(input.prompt);
      conversation.push({ role: 'user', content: input.prompt });
    } else {
      throw new AiInvalidChatInputError('AI chat requires a prompt or a non-empty messages array');
    }

    return [{ role: 'system', content: template.system }, ...conversation];
  }

  private assertValidMessage(message: AIMessage | undefined): void {
    if (!message || !VALID_ROLES.has(message.role) || typeof message.content !== 'string') {
      throw new AiInvalidChatInputError(
        'AI chat messages must have a valid role and string content',
      );
    }
    this.assertContentLength(message.content);
  }

  private assertContentLength(content: string): void {
    if (content.length === 0 || content.length > MAX_MESSAGE_CHARS) {
      throw new AiInvalidChatInputError(
        `AI chat message content must be between 1 and ${MAX_MESSAGE_CHARS} characters`,
      );
    }
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
