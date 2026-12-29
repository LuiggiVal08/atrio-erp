import {
  BadRequestException,
  BadGatewayException,
  HttpException,
  HttpStatus,
  Controller,
  Post,
  Body,
  Param,
  Req,
  UseGuards,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { RequireModule } from '@/common/guards/require-module.decorator';
import { assertTenantAccess } from '@/core/ai-providers/infrastructure/tenant-access.policy';

import { SummarizeDashboardUseCase } from '../application/summarize-dashboard.use-case';
import { SummarizeDashboardDto } from './dto/summarize-dashboard.dto';

@ApiTags('Reports AI')
@ApiBearerAuth()
@Controller('tenants/:tenantId/reports/ai')
@UseGuards(JwtAuthGuard, RbacGuard)
export class ReportsAiController {
  constructor(private readonly useCase: SummarizeDashboardUseCase) {}

  @Post('summary')
  @RequirePermission('ai-provider:chat:use')
  @RequireModule('reports')
  async summarize(
    @Param('tenantId') tenantId: string,
    @Req() req: any,
    @Body() dto: SummarizeDashboardDto,
  ) {
    assertTenantAccess(req.user, tenantId, 'use AI reports assistant');
    try {
      return await this.useCase.execute(tenantId, dto.focus ?? 'all');
    } catch (error) {
      const err = error as { code?: string; message?: string };
      if (err.code === 'AI_GLOBAL_DISABLED') throw new ServiceUnavailableException(err.message);
      if (err.code === 'AI_RATE_LIMIT')
        throw new HttpException(err.message ?? 'Rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
      if (err.code === 'AI_ASSISTANT_DISABLED') throw new ServiceUnavailableException(err.message);
      if (err.code === 'AI_NOT_CONFIGURED') throw new ServiceUnavailableException(err.message);
      if (err.code === 'AI_PROVIDER_ERROR') throw new BadGatewayException(err.message);
      if (err.code === 'AI_INVALID_CHAT_INPUT') throw new BadRequestException(err.message);
      throw error;
    }
  }
}
