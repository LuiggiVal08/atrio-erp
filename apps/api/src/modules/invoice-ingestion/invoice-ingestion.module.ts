import { Module } from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { AIProvidersModule } from '@/core/ai-providers/infrastructure/ai-providers.module';
import { NotificationsModule } from '@/modules/notifications/notifications.module';
import { PurchasingModule } from '@/modules/purchasing/purchasing.module';

import { ApplyInvoiceScanUseCase } from './application/apply-invoice-scan.use-case';
import { CreateInvoiceScanUseCase } from './application/create-invoice-scan.use-case';
import { DiscardInvoiceScanUseCase } from './application/discard-invoice-scan.use-case';
import { GetInvoiceScanPrefillUseCase } from './application/get-invoice-scan-prefill.use-case';
import { InvoiceNormalizationService } from './application/invoice-normalization.service';
import { INVOICE_FILES_REPOSITORY } from './domain/invoice-file.repository.interface';
import { INVOICE_SCANS_REPOSITORY } from './domain/invoice-scan.repository.interface';
import { VISION_EXTRACTION_ADAPTER } from './domain/vision-extraction.adapter';
import { AIProviderVisionAdapter } from './infrastructure/ai-provider-vision.adapter';
import { InvoiceIngestionController } from './infrastructure/invoice-ingestion.controller';
import { InvoiceStorageService } from './infrastructure/invoice-storage.service';
import { PrismaInvoiceFilesRepository } from './infrastructure/prisma-invoice-files.repository';
import { PrismaInvoiceScanRepository } from './infrastructure/prisma-invoice-scan.repository';
import { InvoiceScanProcessor } from './jobs/invoice-scan.processor';

@Module({
  imports: [NotificationsModule, PurchasingModule, AIProvidersModule],
  controllers: [InvoiceIngestionController],
  providers: [
    { provide: INVOICE_SCANS_REPOSITORY, useClass: PrismaInvoiceScanRepository },
    { provide: INVOICE_FILES_REPOSITORY, useClass: PrismaInvoiceFilesRepository },
    { provide: VISION_EXTRACTION_ADAPTER, useClass: AIProviderVisionAdapter },
    OperationIdempotencyService,
    InvoiceStorageService,
    InvoiceNormalizationService,
    CreateInvoiceScanUseCase,
    ApplyInvoiceScanUseCase,
    DiscardInvoiceScanUseCase,
    GetInvoiceScanPrefillUseCase,
    InvoiceScanProcessor,
  ],
})
export class InvoiceIngestionModule {}
