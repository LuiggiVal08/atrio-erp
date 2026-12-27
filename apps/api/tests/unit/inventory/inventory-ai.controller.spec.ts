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
  AiNotConfiguredError,
  AiProviderError,
} from '@/core/ai-providers/domain/ai-errors';
import { EnrichProductUseCase } from '@/modules/inventory/application/enrich-product.use-case';
import { InventoryAiController } from '@/modules/inventory/infrastructure/inventory-ai.controller';
import { EnrichProductDto } from '@/modules/inventory/infrastructure/dto/enrich-product.dto';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';
const OTHER_TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7d';

const RESULT = {
  suggestion: '{"suggestedDescription": "OK"}',
  parsed: { suggestedDescription: 'OK' },
  requiresHumanReview: true,
  model: 'test-model',
  provider: 'openai-compatible',
  templateKey: 'inventory-enrich',
  templateVersion: 1,
};

const makeController = (execute: jest.Mock = jest.fn().mockResolvedValue(RESULT)) => ({
  controller: new InventoryAiController({ execute } as unknown as EnrichProductUseCase),
  execute,
});

describe('InventoryAiController', () => {
  afterEach(() => {
    delete process.env.PLATFORM_ADMIN_EMAILS;
  });

  it('exposes POST tenants/:tenantId/inventory/ai/enrich guarded by JWT+RBAC, inventory module, and chat:use permission', () => {
    expect(Reflect.getMetadata(PATH_METADATA, InventoryAiController)).toBe('tenants/:tenantId/inventory/ai');
    expect(Reflect.getMetadata(PATH_METADATA, InventoryAiController.prototype.enrich)).toBe('enrich');
    expect(Reflect.getMetadata(METHOD_METADATA, InventoryAiController.prototype.enrich)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, InventoryAiController)).toEqual([
      JwtAuthGuard,
      RbacGuard,
    ]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, InventoryAiController.prototype.enrich)).toContain(
      'ai-provider:chat:use',
    );
    expect(Reflect.getMetadata(MODULE_KEY, InventoryAiController.prototype.enrich)).toEqual([
      'inventory',
    ]);
  });

  it('delegates to the use case with tenant id and dto', async () => {
    const { controller, execute } = makeController();
    const dto = plainToInstance(EnrichProductDto, { name: 'Hammer', sku: 'HAM-01' });
    const user = { effectiveTenantId: TENANT_ID, email: 'user@tenant.com' };

    const result = await controller.enrich(TENANT_ID, { user }, dto);

    expect(execute).toHaveBeenCalledWith(TENANT_ID, dto);
    expect(result).toEqual(RESULT);
  });

  it('rejects cross-tenant access for regular users', async () => {
    const { controller } = makeController();
    const user = { effectiveTenantId: OTHER_TENANT_ID, email: 'user@tenant.com' };

    await expect(
      controller.enrich(TENANT_ID, { user }, plainToInstance(EnrichProductDto, { name: 'Hammer' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows platform admins on any tenant', async () => {
    process.env.PLATFORM_ADMIN_EMAILS = 'root@atrio.com';
    const { controller, execute } = makeController();
    const dto = plainToInstance(EnrichProductDto, { name: 'Hammer' });
    const user = { effectiveTenantId: OTHER_TENANT_ID, email: 'root@atrio.com' };

    await expect(controller.enrich(TENANT_ID, { user }, dto)).resolves.toEqual(RESULT);
    expect(execute).toHaveBeenCalledWith(TENANT_ID, dto);
  });

  it.each([
    [new AiAssistantDisabledError('inventory'), ServiceUnavailableException],
    [new AiNotConfiguredError(), ServiceUnavailableException],
    [new AiProviderError('upstream failed'), BadGatewayException],
  ])('maps %s to the expected HTTP exception', async (error, expected) => {
    const { controller } = makeController(jest.fn().mockRejectedValue(error));
    const user = { effectiveTenantId: TENANT_ID, email: 'user@tenant.com' };
    const dto = plainToInstance(EnrichProductDto, { name: 'Hammer' });

    await expect(controller.enrich(TENANT_ID, { user }, dto)).rejects.toBeInstanceOf(expected);
  });

  describe('EnrichProductDto validation', () => {
    it('accepts valid product input', async () => {
      const dto = plainToInstance(EnrichProductDto, {
        name: 'Hammer',
        sku: 'HAM-01',
        category: 'Tools',
        currentDescription: 'Sturdy hammer',
      });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('rejects missing name', async () => {
      const dto = plainToInstance(EnrichProductDto, { sku: 'HAM-01' });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
    });

    it('rejects name exceeding max length of 200', async () => {
      const dto = plainToInstance(EnrichProductDto, { name: 'a'.repeat(201) });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
    });
  });
});
