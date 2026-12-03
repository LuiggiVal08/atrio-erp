import { Controller, Post, Get, Param, Body, UseGuards, Inject, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { FiscalService } from '../domain/fiscal.service';
import { FiscalProcessorService } from '../application/fiscal-processor.service';
import { PrepareFiscalDocumentUseCase } from '../application/prepare-fiscal-document.use-case';
import { SubmitFiscalDocumentUseCase } from '../application/submit-fiscal-document.use-case';
import { CheckFiscalDocumentStatusUseCase } from '../application/check-fiscal-document-status.use-case';
import {
  FISCAL_DOCUMENT_REPOSITORY,
  type FiscalDocumentRepository,
} from '../domain/fiscal-document.repository.interface';
import type { FiscalInvoiceData, ContributorType } from '@atrio/core-accounting';

@ApiTags('Fiscal')
@Controller('fiscal')
@UseGuards(JwtAuthGuard, RbacGuard)
export class FiscalController {
  constructor(
    private readonly fiscalService: FiscalService,
    private readonly processor: FiscalProcessorService,
    private readonly prepare: PrepareFiscalDocumentUseCase,
    private readonly submit: SubmitFiscalDocumentUseCase,
    @Inject(FISCAL_DOCUMENT_REPOSITORY)
    private readonly fiscalDocuments: FiscalDocumentRepository,
  ) {}

  @Post('calculate')
  @RequirePermission('sales:invoice:fiscal')
  @ApiOperation({ summary: 'Calcular impuestos y retenciones para una factura' })
  calculateTaxes(@Body() body: { invoiceId: string }, @CurrentUser() user: any) {
    return this.processor.processInvoice(body.invoiceId);
  }

  @Post('submit')
  @RequirePermission('sales:invoice:fiscal')
  @ApiOperation({ summary: 'Enviar factura al ente fiscal (DIAN/SENIAT)' })
  submitToFiscal(@Body() body: { invoiceId: string }, @CurrentUser() user: any) {
    return this.processor.submitToFiscalEntity(body.invoiceId);
  }

  @Get('strategies')
  @RequirePermission('sales:invoice:fiscal')
  @ApiOperation({ summary: 'Listar estrategias fiscales disponibles' })
  getStrategies() {
    return { countries: this.fiscalService.getAllCountries() };
  }

  @Post('documents/:documentId/prepare')
  @RequirePermission('sales:invoice:fiscal')
  @ApiOperation({ summary: 'Build the immutable canonical fiscal snapshot of a document' })
  prepareDocument(@Param('documentId') documentId: string, @CurrentUser() user: any) {
    return this.prepare.execute({
      documentId,
      tenantId: user.effectiveTenantId,
    });
  }

  @Post('documents/:fiscalDocumentId/submit')
  @RequirePermission('sales:invoice:fiscal')
  @ApiOperation({ summary: 'Submit a fiscal document through its country driver' })
  submitDocument(
    @Param('fiscalDocumentId') fiscalDocumentId: string,
    @CurrentUser() user: any,
  ) {
    return this.submit.execute({
      fiscalDocumentId,
      tenantId: user.effectiveTenantId,
      actorId: user.id,
    });
  }

  @Get('documents/:fiscalDocumentId')
  @RequirePermission('sales:invoice:read')
  @ApiOperation({ summary: 'Read the fiscal document snapshot and current fiscal status' })
  async getDocument(
    @Param('fiscalDocumentId') fiscalDocumentId: string,
    @CurrentUser() user: any,
  ) {
    const record = await this.fiscalDocuments.findById(fiscalDocumentId);
    if (!record || record.tenantId !== user.effectiveTenantId) {
      throw new NotFoundException('Fiscal document not found');
    }
    return record;
  }

  @Get('details/:invoiceId')
  @RequirePermission('sales:invoice:read')
  @ApiOperation({ summary: 'Obtener detalles fiscales de una factura' })
  getFiscalDetails(@Param('invoiceId') invoiceId: string) {
    return this.processor.getFiscalDetails(invoiceId);
  }
}
