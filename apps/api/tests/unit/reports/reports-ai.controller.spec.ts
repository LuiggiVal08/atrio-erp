import {
  BadGatewayException,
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
import { SummarizeDashboardUseCase } from '@/modules/reports/application/summarize-dashboard.use-case';
import { SummarizeDashboardDto } from '@/modules/reports/infrastructure/dto/summarize-dashboard.dto';
import { ReportsAiController } from '@/modules/reports/infrastructure/reports-ai.controller';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';
const OTHER_TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7d';

const RESULT = {
  summary: 'Dashboard summary',
  model: 'test-model',
  provider: 'openai-compatible',
  templateKey: 'reports-summary',
  templateVersion: 1,
};

const makeController = (execute: jest.Mock = jest.fn().mockResolvedValue(RESULT)) => ({
  controller: new ReportsAiController({ execute } as unknown as SummarizeDashboardUseCase),
  execute,
});

describe('ReportsAiController', () => {
  afterEach(() => {
    delete process.env.PLATFORM_ADMIN_EMAILS;
  });

  it('exposes POST tenants/:tenantId/reports/ai/summary guarded by JWT+RBAC, reports module, and chat:use permission', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ReportsAiController)).toBe(
      'tenants/:tenantId/reports/ai',
    );
    expect(Reflect.getMetadata(PATH_METADATA, ReportsAiController.prototype.summarize)).toBe(
      'summary',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, ReportsAiController.prototype.summarize)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, ReportsAiController)).toEqual([
      JwtAuthGuard,
      RbacGuard,
    ]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, ReportsAiController.prototype.summarize)).toContain(
      'ai-provider:chat:use',
    );
    expect(Reflect.getMetadata(MODULE_KEY, ReportsAiController.prototype.summarize)).toEqual([
      'reports',
    ]);
  });

  it('delegates to the use case with tenant id and focus', async () => {
    const { controller, execute } = makeController();
    const dto = plainToInstance(SummarizeDashboardDto, { focus: 'sales' });
    const user = { effectiveTenantId: TENANT_ID, email: 'user@tenant.com' };

    const result = await controller.summarize(TENANT_ID, { user }, dto);

    expect(execute).toHaveBeenCalledWith(TENANT_ID, 'sales');
    expect(result).toEqual(RESULT);
  });

  it('defaults focus to all when dto.focus is omitted', async () => {
    const { controller, execute } = makeController();
    const dto = plainToInstance(SummarizeDashboardDto, {});
    const user = { effectiveTenantId: TENANT_ID, email: 'user@tenant.com' };

    await controller.summarize(TENANT_ID, { user }, dto);
    expect(execute).toHaveBeenCalledWith(TENANT_ID, 'all');
  });

  it('rejects cross-tenant access for regular users', async () => {
    const { controller } = makeController();
    const user = { effectiveTenantId: OTHER_TENANT_ID, email: 'user@tenant.com' };

    await expect(
      controller.summarize(TENANT_ID, { user }, plainToInstance(SummarizeDashboardDto, {})),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows platform admins on any tenant', async () => {
    process.env.PLATFORM_ADMIN_EMAILS = 'root@atrio.com';
    const { controller, execute } = makeController();
    const user = { effectiveTenantId: OTHER_TENANT_ID, email: 'root@atrio.com' };

    await expect(
      controller.summarize(TENANT_ID, { user }, plainToInstance(SummarizeDashboardDto, {})),
    ).resolves.toEqual(RESULT);
    expect(execute).toHaveBeenCalledWith(TENANT_ID, 'all');
  });

  it.each([
    [new AiAssistantDisabledError('reports'), ServiceUnavailableException],
    [new AiNotConfiguredError(), ServiceUnavailableException],
    [new AiProviderError('upstream failed'), BadGatewayException],
  ])('maps %s to the expected HTTP exception', async (error, expected) => {
    const { controller } = makeController(jest.fn().mockRejectedValue(error));
    const user = { effectiveTenantId: TENANT_ID, email: 'user@tenant.com' };

    await expect(
      controller.summarize(TENANT_ID, { user }, plainToInstance(SummarizeDashboardDto, {})),
    ).rejects.toBeInstanceOf(expected);
  });

  describe('SummarizeDashboardDto validation', () => {
    it.each(['all', 'sales', 'inventory', 'cash'])('accepts valid focus %s', async (focus) => {
      const dto = plainToInstance(SummarizeDashboardDto, { focus });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('accepts empty dto (optional focus)', async () => {
      const dto = plainToInstance(SummarizeDashboardDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('rejects invalid focus values', async () => {
      const dto = plainToInstance(SummarizeDashboardDto, { focus: 'invalid' });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
    });
  });
});
