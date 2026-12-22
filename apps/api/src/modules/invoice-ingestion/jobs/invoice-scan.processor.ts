import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';

import { MainGateway } from '@/infrastructure/websocket/main.gateway';
import { NotificationsService } from '@/modules/notifications/application/notifications.service';

import { InvoiceNormalizationService } from '../application/invoice-normalization.service';
import {
  INVOICE_FILES_REPOSITORY,
  InvoiceFilesRepository,
} from '../domain/invoice-file.repository.interface';
import {
  INVOICE_SCANS_REPOSITORY,
  InvoiceScanRepository,
} from '../domain/invoice-scan.repository.interface';
import {
  VISION_EXTRACTION_ADAPTER,
  VisionExtractionAdapter,
} from '../domain/vision-extraction.adapter';
import { InvoiceStorageService } from '../infrastructure/invoice-storage.service';

interface InvoiceScanJobData {
  scanId: string;
  tenantId: string;
}

@Processor('invoice-scan')
@Injectable()
export class InvoiceScanProcessor extends WorkerHost {
  private readonly logger = new Logger(InvoiceScanProcessor.name);

  constructor(
    @Inject(INVOICE_SCANS_REPOSITORY)
    private readonly scans: InvoiceScanRepository,
    @Inject(INVOICE_FILES_REPOSITORY)
    private readonly files: InvoiceFilesRepository,
    private readonly storage: InvoiceStorageService,
    @Inject(VISION_EXTRACTION_ADAPTER)
    private readonly vision: VisionExtractionAdapter,
    private readonly normalization: InvoiceNormalizationService,
    private readonly notifications: NotificationsService,
    private readonly gateway: MainGateway,
  ) {
    super();
  }

  async process(job: Job<InvoiceScanJobData>): Promise<void> {
    const { scanId, tenantId } = job.data;
    const scan = await this.scans.findById(tenantId, scanId);
    if (!scan) {
      this.logger.warn(`Invoice scan ${scanId} not found for tenant`);
      return;
    }
    if (scan.data.status !== 'PENDING') {
      return;
    }

    await this.scans.update(tenantId, scanId, { status: 'PROCESSING', error: null });

    try {
      const file = await this.files.findById(tenantId, scan.data.fileId);
      if (!file) {
        throw new Error('Invoice file not found');
      }

      const buffer = await this.storage.download(tenantId, file.storageKey);
      const extraction = await this.vision.extract({
        buffer,
        mimeType: file.mimeType,
        filename: file.originalName,
      });
      const draft = await this.normalization.normalize(
        tenantId,
        extraction.fields,
        extraction.confidence,
      );

      await this.scans.update(tenantId, scanId, {
        status: 'READY_FOR_REVIEW',
        provider: extraction.provider,
        model: extraction.model,
        rawExtraction: extraction.fields,
        normalizedDraft: draft as unknown as Record<string, unknown>,
        confidence: extraction.confidence,
        error: null,
      });

      await this.notify(tenantId, scanId, 'ready');
      this.gateway.emitToTenant(tenantId, 'invoice-scan.ready', { scanId });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      const attempts = job.opts.attempts ?? 1;
      const isFinalAttempt = job.attemptsMade + 1 >= attempts;

      this.logger.error(`Invoice scan ${scanId} failed (attempt ${job.attemptsMade + 1}/${attempts})`);

      if (isFinalAttempt) {
        await this.scans.update(tenantId, scanId, {
          status: 'FAILED',
          error: message.slice(0, 500),
        });
        await this.notify(tenantId, scanId, 'failed');
        this.gateway.emitToTenant(tenantId, 'invoice-scan.failed', { scanId });
      } else {
        await this.scans.update(tenantId, scanId, { status: 'PENDING' });
      }

      throw error;
    }
  }

  private async notify(
    tenantId: string,
    scanId: string,
    kind: 'ready' | 'failed',
  ): Promise<void> {
    try {
      await this.notifications.record({
        tenantId,
        category: 'SYSTEM',
        type: kind === 'ready' ? 'INVOICE_SCAN_READY' : 'INVOICE_SCAN_FAILED',
        titleKey:
          kind === 'ready'
            ? 'notifications.invoiceScan.ready'
            : 'notifications.invoiceScan.failed',
        params: { scanId },
        entityType: 'invoice_scan',
        entityId: scanId,
        actionRoute: `/purchasing/invoice-ingestion/${scanId}`,
        dedupeKey: `invoice-scan:${scanId}:${kind}`,
        severity: kind === 'ready' ? 'INFO' : 'CRITICAL',
      });
    } catch (error) {
      this.logger.warn(`Could not record invoice scan notification: ${scanId}`);
    }
  }
}
