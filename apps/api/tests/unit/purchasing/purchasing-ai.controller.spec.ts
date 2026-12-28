import {
  ServiceUnavailableException,
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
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
  AiNotConfiguredError,
  AiProviderError,
  AiInvalidChatInputError,
} from '@/core/ai-providers/domain/ai-errors';
import { CategorizePurchaseLineUseCase } from '@/modules/purchasing/application/categorize-purchase-line.use-case';
import { CategorizePurchaseLineDto } from '@/modules/purchasing/infrastructure/dto/categorize-purchase-line.dto';
import { PurchasingAiController } from '@/modules/purchasing/infrastructure/purchasing-ai.controller';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';
const OTHER_TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7d';

const RESULT = {
  suggestion: { category: 'Supplies', confidence: 0.95, reason: 'Office stationery' },
  allowedCategories: ['Supplies', 'Services'],
  requiresHumanReview: true,
  model: 'test-model',
  provider: 'openai-compatible',
  templateKey: 'purchasing-categorize',
  templateVersion: 1,
};

function makeController(execute: jest.Mock = jest.fn().mockResolvedValue(RESULT)) {
  return {
    controller: new PurchasingAiController({ execute } as unknown as CategorizePurchaseLineUseCase),
    execute,
  };
}

describe('PurchasingAiController', () => {
  afterEach(() => {
    delete process.env.PLATFORM_ADMIN_EMAILS;
  });

  it('exposes POST tenants/:tenantId/purchasing/ai/categorize guarded by JWT+RBAC, purchasing module, and chat:use permission', () => {
    expect(Reflect.getMetadata(PATH_METADATA, PurchasingAiController)).toBe(
      'tenants/:tenantId/purchasing/ai',
    );
    expect(Reflect.getMetadata(PATH_METADATA, PurchasingAiController.prototype.categorize)).toBe(
      'categorize',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, PurchasingAiController.prototype.categorize)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, PurchasingAiController)).toEqual([
      JwtAuthGuard,
      RbacGuard,
    ]);
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, PurchasingAiController.prototype.categorize),
    ).toContain('ai-provider:chat:use');
    expect(Reflect.getMetadata(MODULE_KEY, PurchasingAiController.prototype.categorize)).toEqual([
      'purchasing',
    ]);
  });

  it('delegates to the use case with tenant id and dto', async () => {
    const { controller, execute } = makeController();
    const dto = plainToInstance(CategorizePurchaseLineDto, {
      description: 'Office paper',
      allowedCategories: ['Supplies', 'Services'],
    });
    const user = { effectiveTenantId: TENANT_ID, email: 'user@tenant.com' };

    const res = await controller.categorize(TENANT_ID, { user }, dto);

    expect(execute).toHaveBeenCalledWith(TENANT_ID, dto);
    expect(res).toEqual(RESULT);
  });

  it('enforces tenant access policy (throws ForbiddenException on cross-tenant access)', async () => {
    const { controller, execute } = makeController();
    const dto = plainToInstance(CategorizePurchaseLineDto, {
      description: 'Office paper',
      allowedCategories: ['Supplies'],
    });
    const user = { effectiveTenantId: OTHER_TENANT_ID, email: 'user@tenant.com' };

    await expect(controller.categorize(TENANT_ID, { user }, dto)).rejects.toThrow(
      ForbiddenException,
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it('allows platform admin override across tenants', async () => {
    process.env.PLATFORM_ADMIN_EMAILS = 'admin@platform.com';
    const { controller, execute } = makeController();
    const dto = plainToInstance(CategorizePurchaseLineDto, {
      description: 'Office paper',
      allowedCategories: ['Supplies'],
    });
    const user = { effectiveTenantId: OTHER_TENANT_ID, email: 'admin@platform.com' };

    const res = await controller.categorize(TENANT_ID, { user }, dto);
    expect(execute).toHaveBeenCalledWith(TENANT_ID, dto);
    expect(res).toEqual(RESULT);
  });

  it('maps typed AI errors to appropriate HTTP status codes', async () => {
    const { controller } = makeController(
      jest.fn().mockRejectedValueOnce(new AiAssistantDisabledError('fiscal-purchasing')),
    );
    const dto = plainToInstance(CategorizePurchaseLineDto, {
      description: 'Office paper',
      allowedCategories: ['Supplies'],
    });
    const user = { effectiveTenantId: TENANT_ID };

    await expect(controller.categorize(TENANT_ID, { user }, dto)).rejects.toThrow(
      ServiceUnavailableException,
    );

    const { controller: c2 } = makeController(
      jest.fn().mockRejectedValueOnce(new AiNotConfiguredError('openai')),
    );
    await expect(c2.categorize(TENANT_ID, { user }, dto)).rejects.toThrow(
      ServiceUnavailableException,
    );

    const { controller: c3 } = makeController(
      jest.fn().mockRejectedValueOnce(new AiProviderError('openai error')),
    );
    await expect(c3.categorize(TENANT_ID, { user }, dto)).rejects.toThrow(BadGatewayException);

    const { controller: c4 } = makeController(
      jest.fn().mockRejectedValueOnce(new AiInvalidChatInputError('bad input')),
    );
    await expect(c4.categorize(TENANT_ID, { user }, dto)).rejects.toThrow(BadRequestException);
  });

  describe('DTO Validation', () => {
    it('rejects missing description', async () => {
      const dto = plainToInstance(CategorizePurchaseLineDto, { allowedCategories: ['Supplies'] });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.some((e) => e.property === 'description')).toBe(true);
    });

    it('rejects empty or missing allowedCategories', async () => {
      const dto = plainToInstance(CategorizePurchaseLineDto, {
        description: 'Paper',
        allowedCategories: [],
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.some((e) => e.property === 'allowedCategories')).toBe(true);
    });

    it('accepts valid payload', async () => {
      const dto = plainToInstance(CategorizePurchaseLineDto, {
        description: 'Office paper reams',
        allowedCategories: ['Supplies', 'Services'],
        supplierCategory: 'Vendor',
        taxCode: 'IVA16',
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });
  });
});
