import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';

import {
  GenerateChatCompletionResult,
  GenerateChatCompletionUseCase,
} from '../application/generate-chat-completion.use-case';
import {
  AiCapabilityUnsupportedError,
  AiInvalidChatInputError,
  AiNotConfiguredError,
  AiProviderError,
} from '../domain/ai-errors';
import { ChatCompletionDto } from './dto/ai-chat.dto';
import { assertTenantAccess } from './tenant-access.policy';

/**
 * Non-streaming AI chat endpoint for the effective tenant provider
 * (enabled BYO config → platform default). Errors are mapped to HTTP
 * semantics without leaking provider config or secrets.
 */
@ApiTags('AI Chat')
@ApiBearerAuth()
@Controller('tenants/:tenantId/ai')
@UseGuards(JwtAuthGuard, RbacGuard)
export class AIChatController {
  constructor(private readonly generateChatCompletion: GenerateChatCompletionUseCase) {}

  @Post('chat')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('ai-provider:chat:use')
  @ApiOperation({
    summary:
      'Generate a non-streaming chat completion with the effective AI provider for the tenant',
  })
  async chat(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: ChatCompletionDto,
    @CurrentUser() user: any,
  ): Promise<GenerateChatCompletionResult> {
    assertTenantAccess(user, tenantId, 'use AI chat for');
    try {
      return await this.generateChatCompletion.execute(tenantId, dto);
    } catch (error) {
      throw this.mapError(error);
    }
  }

  private mapError(error: unknown): Error {
    const err = error as { code?: string; message?: string };
    if (err.code === 'AI_GLOBAL_DISABLED') {
      return new ServiceUnavailableException(err.message);
    }
    if (err.code === 'AI_RATE_LIMIT') {
      return new HttpException(err.message ?? 'Rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (error instanceof AiInvalidChatInputError || error instanceof AiCapabilityUnsupportedError) {
      return new BadRequestException(error.message);
    }
    if (error instanceof AiNotConfiguredError) {
      return new ServiceUnavailableException(
        'AI is not available: no tenant provider enabled and no platform default configured',
      );
    }
    if (error instanceof AiProviderError) {
      // AiProviderError messages are contractually non-PII and secret-free.
      return new BadGatewayException(error.message);
    }
    return error as Error;
  }
}
