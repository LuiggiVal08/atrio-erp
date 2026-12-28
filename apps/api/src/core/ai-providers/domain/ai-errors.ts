export type AICapability = 'chat' | 'vision';

/** Base class for typed AI domain errors. */
export class AiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

/** No provider is usable: tenant config missing/disabled/incomplete and no platform default. */
export class AiNotConfiguredError extends AiError {
  constructor(detail?: string) {
    super(
      'AI_NOT_CONFIGURED',
      detail ??
        'AI is not configured: no tenant provider enabled and no platform default available',
    );
  }
}

/** A provider call (chat/vision) failed at the provider level. */
export class AiProviderError extends AiError {
  constructor(message: string) {
    super('AI_PROVIDER_ERROR', message);
  }
}

/** Chat input violates limits or references an unknown prompt template. */
export class AiInvalidChatInputError extends AiError {
  constructor(message: string) {
    super('AI_INVALID_CHAT_INPUT', message);
  }
}

/** The resolved provider does not declare the requested capability. */
export class AiCapabilityUnsupportedError extends AiError {
  constructor(provider: string, capability: AICapability, tenantId?: string) {
    super(
      'AI_CAPABILITY_UNSUPPORTED',
      `AI provider ${provider} does not support capability ${capability}${
        tenantId ? ` (tenant ${tenantId})` : ''
      }`,
    );
  }
}

/** Platform-wide AI kill-switch is enabled (AI_GLOBAL_ENABLED=false). */
export class AiGlobalDisabledError extends AiError {
  constructor() {
    super('AI_GLOBAL_DISABLED', 'AI is temporarily disabled by the platform kill-switch');
  }
}

/** Tenant exceeded its AI request quota for the current minute window. */
export class AiRateLimitError extends AiError {
  constructor(limit: number) {
    super(
      'AI_RATE_LIMIT',
      `AI request quota exceeded for this tenant (${limit} requests per minute)`,
    );
  }
}

/** Scoped assistant is disabled by tenant opt-in flag or global kill-switch. */
export class AiAssistantDisabledError extends AiError {
  constructor(assistantKey: string) {
    super('AI_ASSISTANT_DISABLED', `AI assistant "${assistantKey}" is disabled for this tenant`);
  }
}
