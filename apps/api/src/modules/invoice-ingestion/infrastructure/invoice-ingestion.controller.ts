import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';

import { ApplyInvoiceScanUseCase } from '../application/apply-invoice-scan.use-case';
import { CreateInvoiceScanUseCase } from '../application/create-invoice-scan.use-case';
import { DiscardInvoiceScanUseCase } from '../application/discard-invoice-scan.use-case';
import { GetInvoiceScanPrefillUseCase } from '../application/get-invoice-scan-prefill.use-case';
import {
  INVOICE_SCANS_REPOSITORY,
  InvoiceScanRepository,
} from '../domain/invoice-scan.repository.interface';
import { ApplyInvoiceScanDto, ListInvoiceScansDto } from './dto/invoice-scan.dto';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

@ApiTags('Invoice Ingestion')
@ApiBearerAuth()
@Controller('invoice-ingestion/scans')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('purchasing')
export class InvoiceIngestionController {
  constructor(
    private readonly createScan: CreateInvoiceScanUseCase,
    private readonly applyScan: ApplyInvoiceScanUseCase,
    private readonly discardScan: DiscardInvoiceScanUseCase,
    private readonly prefillScan: GetInvoiceScanPrefillUseCase,
    @Inject(INVOICE_SCANS_REPOSITORY)
    private readonly scans: InvoiceScanRepository,
  ) {}

  @Post()
  @RequirePermission('purchasing:invoice:scan')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload an invoice/receipt and enqueue AI extraction' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES },
      fileFilter: (
        _req: any,
        file: Express.Multer.File,
        callback: (error: Error | null, acceptFile: boolean) => void,
      ) => {
        if (!ALLOWED_MIME.includes(file.mimetype)) {
          return callback(new BadRequestException('Unsupported file type'), false);
        }
        callback(null, true);
      },
    }),
  )
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('sourceType') sourceType: string | undefined,
    @CurrentUser() user: any,
  ) {
    if (!file) {
      throw new BadRequestException('A file is required');
    }
    const scan = await this.createScan.execute({
      tenantId: this.tenantId(user),
      userId: user.id,
      sourceType: sourceType === 'RECEIPT' ? 'RECEIPT' : 'INVOICE',
      file: {
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        buffer: file.buffer,
      },
    });
    return scan.toJSON();
  }

  @Get()
  @RequirePermission('purchasing:invoice:scan')
  @ApiOperation({ summary: 'List invoice scans for the current tenant' })
  async list(@CurrentUser() user: any, @Query() query: ListInvoiceScansDto) {
    const result = await this.scans.list(this.tenantId(user), {
      status: query.status,
      limit: query.limit,
      offset: query.offset,
    });
    return { items: result.items.map((item) => item.toJSON()), total: result.total };
  }

  @Get(':id')
  @RequirePermission('purchasing:invoice:scan')
  @ApiOperation({ summary: 'Get an invoice scan and its normalized draft' })
  async get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any) {
    const scan = await this.scans.findById(this.tenantId(user), id);
    if (!scan) {
      throw new NotFoundException('Invoice scan not found');
    }
    return scan.toJSON();
  }

  @Get(':id/prefill')
  @RequirePermission('purchasing:invoice:scan')
  @ApiOperation({
    summary: 'Get a read-only prefill suggestion for PO/invoice forms from a reviewed scan',
  })
  async prefill(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any) {
    return this.prefillScan.execute(this.tenantId(user), id);
  }

  @Post(':id/apply')
  @RequirePermission('purchasing:invoice:scan:apply')
  @ApiOperation({ summary: 'Apply a reviewed scan as a draft purchase order' })
  async apply(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ApplyInvoiceScanDto,
    @CurrentUser() user: any,
  ) {
    const result = await this.applyScan.execute(
      this.tenantId(user),
      id,
      user.id,
      body?.warehouseId,
    );
    return {
      scan: result.scan.toJSON(),
      purchaseOrderId: result.purchaseOrderId,
      documentId: result.documentId,
    };
  }

  @Post(':id/discard')
  @RequirePermission('purchasing:invoice:scan:discard')
  @ApiOperation({ summary: 'Discard an invoice scan' })
  async discard(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any) {
    const scan = await this.discardScan.execute(this.tenantId(user), id);
    return scan.toJSON();
  }

  private tenantId(user: any): string {
    if (!user?.effectiveTenantId) {
      throw new BadRequestException('Tenant context is required');
    }
    return user.effectiveTenantId;
  }
}
