import { AIProviderResolver } from '../../../src/core/ai-providers/application/ai-provider.resolver';
import { GenerateChatCompletionUseCase } from '../../../src/core/ai-providers/application/generate-chat-completion.use-case';
import {
  AiInvalidChatInputError,
  AiNotConfiguredError,
} from '../../../src/core/ai-providers/domain/ai-errors';
import {
  AIChatResult,
  AIProvider,
} from '../../../src/core/ai-providers/domain/ai-provider.interface';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';

const CHAT_RESULT: AIChatResult = {
  content: 'Hola, ¿en qué ayudo?',
  model: 'test-model',
  provider: 'openai-compatible',
  usage: { promptTokens: 5, completionTokens: 8, totalTokens: 13 },
};

const makeProvider = (result: AIChatResult = CHAT_RESULT): AIProvider =>
  ({
    config: {
      provider: 'openai-compatible',
      baseUrl: 'https://provider.example/v1',
      apiKey: 'sk-secret-key-do-not-leak',
      model: 'test-model',
    },
    chat: jest.fn().mockResolvedValue(result),
    vision: jest.fn(),
  }) as unknown as AIProvider;

const makeUseCase = (
  provider: AIProvider = makeProvider(),
  resolve: jest.Mock = jest.fn().mockResolvedValue(provider),
) => {
  const resolver = { resolve } as unknown as AIProviderResolver;
  return { useCase: new GenerateChatCompletionUseCase(resolver), resolve, provider };
};

describe('GenerateChatCompletionUseCase', () => {
  it('resolves the chat capability for the tenant and returns completion metadata', async () => {
    const { useCase, resolve, provider } = makeUseCase();

    const result = await useCase.execute(TENANT_ID, { prompt: 'hola' });

    expect(resolve).toHaveBeenCalledWith(TENANT_ID, 'chat');
    expect(result).toMatchObject({
      content: CHAT_RESULT.content,
      model: 'test-model',
      provider: 'openai-compatible',
      usage: { totalTokens: 13 },
      templateKey: 'generic-assistant',
      templateVersion: 1,
    });
    const chatInput = (provider.chat as jest.Mock).mock.calls[0][0];
    expect(chatInput.stream).toBe(false);
    expect(chatInput.messages[0]).toMatchObject({ role: 'system' });
    expect(chatInput.messages.at(-1)).toMatchObject({ role: 'user', content: 'hola' });
  });

  it('builds messages from an explicit messages array after the template system message', async () => {
    const { useCase, provider } = makeUseCase();

    await useCase.execute(TENANT_ID, {
      messages: [
        { role: 'user', content: 'primero' },
        { role: 'assistant', content: 'respuesta' },
        { role: 'user', content: 'segundo' },
      ],
    });

    const chatInput = (provider.chat as jest.Mock).mock.calls[0][0];
    expect(chatInput.messages).toHaveLength(4);
    expect(chatInput.messages[0].role).toBe('system');
    expect(chatInput.messages[1]).toMatchObject({ role: 'user', content: 'primero' });
    expect(chatInput.messages[3]).toMatchObject({ role: 'user', content: 'segundo' });
  });

  it('applies bounded defaults and clamps temperature/maxTokens', async () => {
    const { useCase, provider } = makeUseCase();

    await useCase.execute(TENANT_ID, { prompt: 'x', temperature: 9, maxTokens: 999_999 });

    const chatInput = (provider.chat as jest.Mock).mock.calls[0][0];
    expect(chatInput.temperature).toBeLessThanOrEqual(2);
    expect(chatInput.maxTokens).toBe(4096);
  });

  it('never leaks provider secrets in the result', async () => {
    const { useCase } = makeUseCase();

    const result = await useCase.execute(TENANT_ID, { prompt: 'hola' });

    expect(JSON.stringify(result)).not.toContain('sk-secret-key-do-not-leak');
    expect(JSON.stringify(result)).not.toContain('https://provider.example');
  });

  it('propagates typed resolver errors (not configured)', async () => {
    const { useCase } = makeUseCase(
      makeProvider(),
      jest.fn().mockRejectedValue(new AiNotConfiguredError()),
    );

    await expect(useCase.execute(TENANT_ID, { prompt: 'hola' })).rejects.toBeInstanceOf(
      AiNotConfiguredError,
    );
  });

  it('rejects an unknown prompt template', async () => {
    const { useCase, provider } = makeUseCase();

    await expect(
      useCase.execute(TENANT_ID, { prompt: 'hola', templateKey: 'nope' }),
    ).rejects.toBeInstanceOf(AiInvalidChatInputError);
    expect(provider.chat).not.toHaveBeenCalled();
  });

  it('rejects an unknown template version', async () => {
    const { useCase } = makeUseCase();

    await expect(
      useCase.execute(TENANT_ID, { prompt: 'hola', templateVersion: 99 }),
    ).rejects.toBeInstanceOf(AiInvalidChatInputError);
  });

  it('rejects when neither prompt nor messages are provided', async () => {
    const { useCase, provider } = makeUseCase();

    await expect(useCase.execute(TENANT_ID, {})).rejects.toBeInstanceOf(AiInvalidChatInputError);
    expect(provider.chat).not.toHaveBeenCalled();
  });

  it('enforces message count and content length bounds', async () => {
    const many = Array.from({ length: 40 }, (_, i) => ({
      role: 'user' as const,
      content: `m${i}`,
    }));
    const { useCase: a } = makeUseCase();
    await expect(a.execute(TENANT_ID, { messages: many })).rejects.toBeInstanceOf(
      AiInvalidChatInputError,
    );

    const { useCase: b } = makeUseCase();
    await expect(b.execute(TENANT_ID, { prompt: 'x'.repeat(17_000) })).rejects.toBeInstanceOf(
      AiInvalidChatInputError,
    );

    const { useCase: c } = makeUseCase();
    await expect(
      c.execute(TENANT_ID, { messages: [{ role: 'user', content: 'x'.repeat(17_000) }] }),
    ).rejects.toBeInstanceOf(AiInvalidChatInputError);
  });
});
