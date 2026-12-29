import {
  BadRequestException,
  BadGatewayException,
  Controller,
  Post,
  Body,
  Param,
  Req,
  UseGuards,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { RequireModule } from '@/common/guards/require-module.decorator';
import { assertTenantAccess } from '@/core/ai-providers/infrastructure/tenant-access.policy';

import { DraftContactMessageUseCase } from '../application/draft-contact-message.use-case';
import { DraftContactMessageDto } from './dto/draft-contact-message.dto';

@ApiTags('Client Vendor AI')
@ApiBearerAuth()
@Controller('tenants/:tenantId/client-vendor/ai')
@UseGuards(JwtAuthGuard, RbacGuard)
export class ClientVendorAiController {
  constructor(private readonly useCase: DraftContactMessageUseCase) {}

  @Post('contact-draft')
  @RequirePermission('ai-provider:chat:use')
  @RequireModule('client-vendor')
  async contactDraft(
    @Param('tenantId') tenantId: string,
    @Req() req: any,
    @Body() dto: DraftContactMessageDto,
  ) {
    assertTenantAccess(req.user, tenantId, 'use AI contact assistant');
    try {
      return await this.useCase.execute(tenantId, dto);
    } catch (error) {
      const err = error as { code?: string; message?: string };
      if (err.code === 'AI_GLOBAL_DISABLED') throw new ServiceUnavailableException(err.message);
      if (err.code === 'AI_RATE_LIMIT')
        throw new HttpException(err.message ?? 'Rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
      if (err.code === 'AI_ASSISTANT_DISABLED') throw new ServiceUnavailableException(err.message);
      if (err.code === 'AI_NOT_CONFIGURED') throw new ServiceUnavailableException(err.message);
      if (err.code === 'AI_CAPABILITY_UNSUPPORTED')
        throw new ServiceUnavailableException(err.message);
      if (err.code === 'AI_PROVIDER_ERROR') throw new BadGatewayException(err.message);
      if (err.code === 'AI_INVALID_CHAT_INPUT') throw new BadRequestException(err.message);
      throw error;
    }
  }
}
