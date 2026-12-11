import * as crypto from 'crypto';
import { extname } from 'path';

import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { v4 as uuid } from 'uuid';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { MinioStorageService } from '../../reports/infrastructure/minio-storage.service';

const imageFileSelect = { id: true, originalName: true, storageKey: true, mimeType: true } as const;

@ApiTags('Inventory')
@Controller('inventory/categories')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('inventory')
export class ProductCategoryImageController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MinioStorageService,
  ) {}

  @Post(':id/image')
  @RequirePermission('inventory:category:update')
  @ApiOperation({ summary: 'Upload category image' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      fileFilter: (_req, file, callback) => callback(null, file.mimetype.startsWith('image/')),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadImage(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: { id: string; tenantId: string },
  ) {
    if (!file) throw new BadRequestException('No image provided');
    const category = await this.prisma.productCategory.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!category) throw new NotFoundException('Category not found');

    const filename = `${uuid()}${extname(file.originalname)}`;
    const storageKey = `categories/${filename}`;
    await this.storage.uploadAsset(user.tenantId, storageKey, file.buffer, {
      'Content-Type': file.mimetype,
    });
    const record = await this.prisma.file.create({
      data: {
        tenantId: user.tenantId,
        originalName: file.originalname,
        storageKey,
        mimeType: file.mimetype,
        sizeBytes: BigInt(file.size),
        checksumSha256: crypto.createHash('sha256').update(file.buffer).digest('hex'),
        uploadedById: user.id,
      },
    });
    const updated = await this.prisma.productCategory.update({
      where: { id },
      data: { imageFileId: record.id },
      include: { imageFile: { select: imageFileSelect } },
    });
    return {
      ...updated,
      imageUrl: await this.storage.getSignedUrl(user.tenantId, updated.imageFile!.storageKey),
    };
  }

  @Get(':id/image')
  @RequirePermission('inventory:category:read')
  @ApiOperation({ summary: 'Get category image' })
  async getImage(
    @Param('id') id: string,
    @CurrentUser() user: { tenantId: string },
    @Res() response: any,
  ) {
    const category = await this.prisma.productCategory.findFirst({
      where: { id, tenantId: user.tenantId },
      include: { imageFile: { select: { storageKey: true, mimeType: true } } },
    });
    if (!category?.imageFile) throw new NotFoundException('Category image not found');
    const stream = await this.storage.getAsset(user.tenantId, category.imageFile.storageKey);
    response.type(category.imageFile.mimeType);
    stream.pipe(response);
  }
}
