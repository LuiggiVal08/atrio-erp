import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { PERMISSIONS_KEY } from '@/common/auth/require-permission.decorator';
import { MODULE_KEY } from '@/common/guards/require-module.decorator';
import {
  AiAssistantDisabledError,
  AiCapabilityUnsupportedError,
  AiNotConfiguredError,
  AiProviderError,
} from '@/core/ai-providers/domain/ai-errors';
import { DraftContactMessageUseCase } from '@/modules/client-vendor/application/draft-contact-message.use-case';
import { ClientVendorAiController } from '@/modules/client-vendor/infrastructure/client-vendor-ai.controller';
import { DraftContactMessageDto } from '@/modules/client-vendor/infrastructure/dto/draft-contact-message.dto';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';
const OTHER_TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7d';

const RESULT = {
  draft: 'Estimado cliente...',
  requiresHumanReview: true,
  model: 'test-model',
  provider: 'openai-compatible',
  templateKey: 'contact-draft',
  templateVersion: 1,
};

const makeController = (execute: jest.Mock = jest.fn().mockResolvedValue(RESULT)) => ({
  controller: new ClientVendorAiController({ execute } as unknown as DraftContactMessageUseCase),
  execute,
});

describe('ClientVendorAiController', () => {
  afterEach(() => {
    delete process.env.PLATFORM_ADMIN_EMAILS;
  });

  it('exposes POST tenants/:tenantId/client-vendor/ai/contact-draft guarded by JWT+RBAC, client-vendor module, and chat:use permission', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ClientVendorAiController)).toBe(
      'tenants/:tenantId/client-vendor/ai',
    );
    expect(Reflect.getMetadata(PATH_METADATA, ClientVendorAiController.prototype.contactDraft)).toBe(
      'contact-draft',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, ClientVendorAiController.prototype.contactDraft)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, ClientVendorAiController)).toEqual([
      JwtAuthGuard,
      RbacGuard,
    ]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, ClientVendorAiController.prototype.contactDraft)).toContain(
      'ai-provider:chat:use',
    );
    expect(Reflect.getMetadata(MODULE_KEY, ClientVendorAiController.prototype.contactDraft)).toEqual([
      'client-vendor',
    ]);
  });

  it('delegates to the use case with tenant id and dto', async () => {
    const { controller, execute } = makeController();
    const dto = plainToInstance(DraftContactMessageDto, {
      partnerName: 'ACME Corp',
      purpose: 'payment-reminder',
    });
    const user = { effectiveTenantId: TENANT_ID, email: 'user@tenant.com' };

    const res = await controller.contactDraft(TENANT_ID, { user }, dto);

    expect(execute).toHaveBeenCalledWith(TENANT_ID, dto);
    expect(res).toEqual(RESULT);
  });

  it('enforces tenant access policy (throws ForbiddenException on cross-tenant access)', async () => {
    const { controller, execute } = makeController();
    const dto = plainToInstance(DraftContactMessageDto, {
      partnerName: 'ACME Corp',
      purpose: 'general',
    });
    const user = { effectiveTenantId: OTHER_TENANT_ID, email: 'user@tenant.com' };

    await expect(controller.contactDraft(TENANT_ID, { user }, dto)).rejects.toThrow(
      ForbiddenException,
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it('allows platform admin override across tenants', async () => {
    process.env.PLATFORM_ADMIN_EMAILS = 'admin@platform.com';
    const { controller, execute } = makeController();
    const dto = plainToInstance(DraftContactMessageDto, {
      partnerName: 'ACME Corp',
      purpose: 'order-confirmation',
    });
    const user = { effectiveTenantId: OTHER_TENANT_ID, email: 'admin@platform.com' };

    const res = await controller.contactDraft(TENANT_ID, { user }, dto);
    expect(execute).toHaveBeenCalledWith(TENANT_ID, dto);
    expect(res).toEqual(RESULT);
  });

  it('maps typed AI errors to appropriate HTTP status codes', async () => {
    const { controller } = makeController(
      jest.fn().mockRejectedValueOnce(new AiAssistantDisabledError('contacts')),
    );
    const dto = plainToInstance(DraftContactMessageDto, {
      partnerName: 'ACME Corp',
      purpose: 'general',
    });
    const user = { effectiveTenantId: TENANT_ID };

    await expect(controller.contactDraft(TENANT_ID, { user }, dto)).rejects.toThrow(
      ServiceUnavailableException,
    );

    const { controller: c2 } = makeController(
      jest.fn().mockRejectedValueOnce(new AiNotConfiguredError('openai')),
    );
    await expect(c2.contactDraft(TENANT_ID, { user }, dto)).rejects.toThrow(
      ServiceUnavailableException,
    );

    const { controller: c3 } = makeController(
      jest.fn().mockRejectedValueOnce(new AiCapabilityUnsupportedError('chat', 'chat')),
    );
    await expect(c3.contactDraft(TENANT_ID, { user }, dto)).rejects.toThrow(
      ServiceUnavailableException,
    );

    const { controller: c4 } = makeController(
      jest.fn().mockRejectedValueOnce(new AiProviderError('openai error')),
    );
    await expect(c4.contactDraft(TENANT_ID, { user }, dto)).rejects.toThrow(BadGatewayException);
  });

  describe('DTO Validation', () => {
    it('rejects missing partnerName', async () => {
      const dto = plainToInstance(DraftContactMessageDto, { purpose: 'general' });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.some((e) => e.property === 'partnerName')).toBe(true);
    });

    it('rejects invalid purpose', async () => {
      const dto = plainToInstance(DraftContactMessageDto, {
        partnerName: 'ACME Corp',
        purpose: 'invalid-purpose',
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.some((e) => e.property === 'purpose')).toBe(true);
    });

    it('accepts valid payload', async () => {
      const dto = plainToInstance(DraftContactMessageDto, {
        partnerName: 'ACME Corp',
        purpose: 'payment-reminder',
        amount: 500,
        currency: 'USD',
        contextNote: 'Overdue 10 days',
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });
  });
});
