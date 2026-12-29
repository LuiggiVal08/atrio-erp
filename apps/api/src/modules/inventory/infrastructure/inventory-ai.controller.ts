import {
  BadRequestException,
  BadGatewayException,
  Controller,
  Post,
  Body,
  Param,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiConsumes, ApiOperation } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { RequireModule } from '@/common/guards/require-module.decorator';
import { assertTenantAccess } from '@/core/ai-providers/infrastructure/tenant-access.policy';

import { EnrichProductUseCase } from '../application/enrich-product.use-case';
import { ReadProductPhotoUseCase } from '../application/read-product-photo.use-case';
import { EnrichProductDto } from './dto/enrich-product.dto';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];

@ApiTags('Inventory AI')
@ApiBearerAuth()
@Controller('tenants/:tenantId/inventory/ai')
@UseGuards(JwtAuthGuard, RbacGuard)
export class InventoryAiController {
  constructor(
    private readonly useCase: EnrichProductUseCase,
    private readonly readPhotoUseCase: ReadProductPhotoUseCase,
  ) {}

  @Post('enrich')
  @RequirePermission('ai-provider:chat:use')
  @RequireModule('inventory')
  async enrich(
    @Param('tenantId') tenantId: string,
    @Req() req: any,
    @Body() dto: EnrichProductDto,
  ) {
    assertTenantAccess(req.user, tenantId, 'use AI inventory assistant');
    try {
      return await this.useCase.execute(tenantId, dto);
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

  @Post('photo-read')
  @RequirePermission('ai-provider:chat:use')
  @RequireModule('inventory')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Read product details from a photo using AI vision' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES },
      fileFilter: (_req, file, callback) => {
        if (!ALLOWED_MIME.includes(file.mimetype)) {
          return callback(new BadRequestException('Unsupported file type'), false);
        }
        callback(null, true);
      },
    }),
  )
  async photoRead(
    @Param('tenantId') tenantId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: any,
  ) {
    if (!file) {
      throw new BadRequestException('A file is required');
    }
    assertTenantAccess(req.user, tenantId, 'use AI inventory assistant');
    try {
      return await this.readPhotoUseCase.execute(tenantId, {
        buffer: file.buffer,
        mimeType: file.mimetype,
        filename: file.originalname,
      });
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
