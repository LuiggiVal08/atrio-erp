import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';

import {
  GetTenantAIConfigUseCase,
  TenantAIConfigView,
} from '../application/get-tenant-ai-config.use-case';
import { SaveTenantAIConfigUseCase } from '../application/save-tenant-ai-config.use-case';
import {
  TestTenantAIConfigUseCase,
  TenantAIConfigTestResult,
} from '../application/test-tenant-ai-config.use-case';
import { AICapability } from '../domain/ai-errors';
import { SaveTenantAIConfigDto, TestTenantAIConfigDto } from './dto/ai-config.dto';
import { TenantNotFoundForAIConfigError } from './prisma-ai-provider.repository';
import { assertTenantAccess } from './tenant-access.policy';

/**
 * Tenant BYO AI provider configuration (admin/config surface).
 * Secrets are write-only: they are masked in responses and encrypted at rest.
 */
@ApiTags('AI Config')
@ApiBearerAuth()
@Controller('tenants')
@UseGuards(JwtAuthGuard, RbacGuard)
export class AIConfigController {
  constructor(
    private readonly getAIConfig: GetTenantAIConfigUseCase,
    private readonly saveAIConfig: SaveTenantAIConfigUseCase,
    private readonly testAIConfig: TestTenantAIConfigUseCase,
  ) {}

  @Get(':tenantId/ai-config')
  @RequirePermission('ai-provider:config:read')
  @ApiOperation({ summary: 'Get tenant AI provider config (secrets masked)' })
  async getConfig(@Param('tenantId', ParseUUIDPipe) tenantId: string, @CurrentUser() user: any) {
    this.assertTenantAccess(user, tenantId);
    return this.getAIConfig.execute(tenantId);
  }

  @Put(':tenantId/ai-config')
  @RequirePermission('ai-provider:config:update')
  @ApiOperation({ summary: 'Save tenant AI provider config (secrets encrypted at rest)' })
  async updateConfig(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: SaveTenantAIConfigDto,
    @CurrentUser() user: any,
  ): Promise<TenantAIConfigView> {
    this.assertTenantAccess(user, tenantId);
    try {
      await this.saveAIConfig.execute(tenantId, dto);
    } catch (error) {
      if (error instanceof TenantNotFoundForAIConfigError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
    return this.getAIConfig.execute(tenantId);
  }

  @Post(':tenantId/ai-config/test')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('ai-provider:config:test')
  @ApiOperation({ summary: 'Cheap chat/vision ping using the effective provider for the tenant' })
  async testConfig(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: TestTenantAIConfigDto,
    @CurrentUser() user: any,
  ): Promise<TenantAIConfigTestResult> {
    this.assertTenantAccess(user, tenantId);
    try {
      return await this.testAIConfig.execute(tenantId, dto.capability ?? ('chat' as AICapability));
    } catch (error) {
      const err = error as { code?: string; message?: string };
      if (err.code === 'AI_GLOBAL_DISABLED') {
        throw new ServiceUnavailableException(err.message ?? 'AI disabled');
      }
      if (err.code === 'AI_RATE_LIMIT') {
        throw new HttpException(err.message ?? 'Rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
      }
      throw error;
    }
  }

  /**
   * Tenant admins manage only their own tenant; platform admins
   * (PLATFORM_ADMIN_EMAILS, same policy as PlatformAdminGuard) may manage any tenant.
   */
  private assertTenantAccess(user: any, tenantId: string): void {
    assertTenantAccess(user, tenantId, 'manage AI config for');
  }
}
