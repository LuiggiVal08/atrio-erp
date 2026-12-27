import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { JwtAuthGuard } from '../../../src/common/auth/jwt-auth.guard';
import { RbacGuard } from '../../../src/common/auth/rbac.guard';
import { PERMISSIONS_KEY } from '../../../src/common/auth/require-permission.decorator';
import { GenerateChatCompletionUseCase } from '../../../src/core/ai-providers/application/generate-chat-completion.use-case';
import {
  AiCapabilityUnsupportedError,
  AiGlobalDisabledError,
  AiInvalidChatInputError,
  AiNotConfiguredError,
  AiProviderError,
  AiRateLimitError,
} from '../../../src/core/ai-providers/domain/ai-errors';
import { AIChatController } from '../../../src/core/ai-providers/infrastructure/ai-chat.controller';
import { ChatCompletionDto } from '../../../src/core/ai-providers/infrastructure/dto/ai-chat.dto';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';
const OTHER_TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7d';

const RESULT = {
  content: 'Hola',
  model: 'test-model',
  provider: 'openai-compatible',
  templateKey: 'generic-assistant',
  templateVersion: 1,
};

const makeController = (execute: jest.Mock = jest.fn().mockResolvedValue(RESULT)) => ({
  controller: new AIChatController({ execute } as unknown as GenerateChatCompletionUseCase),
  execute,
});

describe('AIChatController', () => {
  afterEach(() => {
    delete process.env.PLATFORM_ADMIN_EMAILS;
  });

  it('exposes POST tenants/:tenantId/ai/chat guarded by JWT+RBAC and the chat:use permission', () => {
    expect(Reflect.getMetadata(PATH_METADATA, AIChatController)).toBe('tenants/:tenantId/ai');
    expect(Reflect.getMetadata(PATH_METADATA, AIChatController.prototype.chat)).toBe('chat');
    expect(Reflect.getMetadata(METHOD_METADATA, AIChatController.prototype.chat)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, AIChatController)).toEqual([
      JwtAuthGuard,
      RbacGuard,
    ]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, AIChatController.prototype.chat)).toContain(
      'ai-provider:chat:use',
    );
  });

  it('delegates to the use case with the tenant id and returns its result', async () => {
    const { controller, execute } = makeController();
    const dto = plainToInstance(ChatCompletionDto, { prompt: 'hola' });
    const user = { effectiveTenantId: TENANT_ID, email: 'user@tenant.com' };

    const result = await controller.chat(TENANT_ID, dto, user);

    expect(execute).toHaveBeenCalledWith(TENANT_ID, dto);
    expect(result).toEqual(RESULT);
  });

  it('rejects cross-tenant access for regular users', async () => {
    const { controller } = makeController();
    const user = { effectiveTenantId: OTHER_TENANT_ID, email: 'user@tenant.com' };

    await expect(controller.chat(TENANT_ID, { prompt: 'hola' } as any, user)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('allows platform admins (PLATFORM_ADMIN_EMAILS) on any tenant', async () => {
    process.env.PLATFORM_ADMIN_EMAILS = 'root@atrio.com, ops@atrio.com';
    const { controller, execute } = makeController();
    const user = { effectiveTenantId: OTHER_TENANT_ID, email: 'Root@Atrio.com' };

    await expect(controller.chat(TENANT_ID, { prompt: 'hola' } as any, user)).resolves.toEqual(
      RESULT,
    );
    expect(execute).toHaveBeenCalledWith(TENANT_ID, expect.anything());
  });

  it.each([
    [new AiInvalidChatInputError('bad input'), BadRequestException],
    [new AiCapabilityUnsupportedError('openai-compatible', 'chat', TENANT_ID), BadRequestException],
    [new AiNotConfiguredError(), ServiceUnavailableException],
    [new AiProviderError('upstream failed'), BadGatewayException],
    [new AiGlobalDisabledError(), ServiceUnavailableException],
    [new AiRateLimitError(60), HttpStatus.TOO_MANY_REQUESTS],
  ])('maps %s to the expected HTTP exception', async (error, expected) => {
    const { controller } = makeController(jest.fn().mockRejectedValue(error));

    if (typeof expected === 'number') {
      const err = await controller
        .chat(TENANT_ID, { prompt: 'hola' } as any, { effectiveTenantId: TENANT_ID })
        .catch((e: any) => e);
      expect(err.getStatus()).toBe(expected);
    } else {
      await expect(
        controller.chat(TENANT_ID, { prompt: 'hola' } as any, { effectiveTenantId: TENANT_ID }),
      ).rejects.toBeInstanceOf(expected);
    }
  });

  it('never leaks provider config/secrets through mapped error messages', async () => {
    const { controller } = makeController(
      jest.fn().mockRejectedValue(new AiProviderError('upstream chat call failed')),
    );

    const err = (await controller
      .chat(TENANT_ID, { prompt: 'hola' } as any, { effectiveTenantId: TENANT_ID })
      .catch((e: unknown) => e)) as any;

    expect(JSON.stringify(err.getResponse?.() ?? err.message)).not.toContain('sk-');
    expect(JSON.stringify(err.getResponse?.() ?? err.message)).not.toContain('apiKey');
  });
});

describe('ChatCompletionDto', () => {
  const validateDto = async (payload: Record<string, unknown>) =>
    validate(plainToInstance(ChatCompletionDto, payload));

  it('accepts a minimal valid payload', async () => {
    const errors = await validateDto({ prompt: 'hola' });
    expect(errors).toHaveLength(0);
  });

  it('accepts messages, template and bounded generation params', async () => {
    const errors = await validateDto({
      messages: [
        { role: 'user', content: 'primero' },
        { role: 'assistant', content: 'respuesta' },
      ],
      templateKey: 'generic-assistant',
      templateVersion: 1,
      temperature: 1.5,
      maxTokens: 2048,
    });
    expect(errors).toHaveLength(0);
  });

  it.each([
    [{ prompt: 'hola', temperature: 5 }, 'temperature above max'],
    [{ prompt: 'hola', temperature: -1 }, 'negative temperature'],
    [{ prompt: 'hola', maxTokens: 100_000 }, 'maxTokens above max'],
    [{ prompt: 'hola', maxTokens: 0 }, 'zero maxTokens'],
    [
      { messages: [{ role: 'tool', content: 'x' }] },
      'invalid message role',
    ],
    [{ messages: [{ role: 'user', content: '' }] }, 'empty message content'],
    [{ prompt: 'x'.repeat(16_001) }, 'prompt too long'],
    [{ messages: Array.from({ length: 33 }, () => ({ role: 'user', content: 'm' })) }, 'too many messages'],
  ])('rejects %s', async (payload, _label) => {
    const errors = await validateDto(payload);
    expect(errors.length).toBeGreaterThan(0);
  });
});
