import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';

import {
  AiCapabilityUnsupportedError,
  AiGlobalDisabledError,
  AiInvalidChatInputError,
  AiNotConfiguredError,
  AiRateLimitError,
} from '@/core/ai-providers/domain/ai-errors';
import { MainGateway } from '@/infrastructure/websocket/main.gateway';
import { NotificationsService } from '@/modules/notifications/application/notifications.service';

import { InvoiceNormalizationService } from '../application/invoice-normalization.service';
import {
  INVOICE_FILES_REPOSITORY,
  InvoiceFilesRepository,
} from '../domain/invoice-file.repository.interface';
import { InvoiceScanStatus } from '../domain/invoice-scan.entity';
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

/** Terminal states are never re-processed (idempotent retries/redelivery). */
const TERMINAL_STATUSES: ReadonlySet<InvoiceScanStatus> = new Set([
  'READY_FOR_REVIEW',
  'APPLIED',
  'DISCARDED',
  'FAILED',
]);

const MAX_ERROR_CHARS = 500;

/** Strips credential-looking tokens and truncates; error text must never leak secrets. */
function sanitizeError(message: string): string {
  return message
    .replace(/sk-[A-Za-z0-9._-]+/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .slice(0, MAX_ERROR_CHARS);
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
    if (TERMINAL_STATUSES.has(scan.data.status)) {
      this.logger.log(
        `Invoice scan ${scanId} already in terminal state ${scan.data.status}; skipping`,
      );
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
        tenantId,
        sourceType: scan.data.sourceType,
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
      const isNonRetryable =
        error instanceof AiNotConfiguredError ||
        error instanceof AiCapabilityUnsupportedError ||
        error instanceof AiInvalidChatInputError ||
        error instanceof AiGlobalDisabledError ||
        error instanceof AiRateLimitError;

      this.logger.error(
        `Invoice scan ${scanId} failed (attempt ${job.attemptsMade + 1}/${attempts}${
          isNonRetryable ? ', non-retryable' : ''
        })`,
      );

      if (isNonRetryable || isFinalAttempt) {
        await this.scans.update(tenantId, scanId, {
          status: 'FAILED',
          error: sanitizeError(message),
        });
        await this.notify(tenantId, scanId, 'failed');
        this.gateway.emitToTenant(tenantId, 'invoice-scan.failed', { scanId });
        // Swallow non-retryable failures so BullMQ does not requeue the job.
        if (isNonRetryable) {
          return;
        }
      } else {
        await this.scans.update(tenantId, scanId, { status: 'PENDING' });
      }

      throw error;
    }
  }

  private async notify(tenantId: string, scanId: string, kind: 'ready' | 'failed'): Promise<void> {
    try {
      await this.notifications.record({
        tenantId,
        category: 'SYSTEM',
        type: kind === 'ready' ? 'INVOICE_SCAN_READY' : 'INVOICE_SCAN_FAILED',
        titleKey:
          kind === 'ready' ? 'notifications.invoiceScan.ready' : 'notifications.invoiceScan.failed',
        params: { scanId },
        entityType: 'invoice_scan',
        entityId: scanId,
        actionRoute: `/purchasing/invoice-ingestion/${scanId}`,
        dedupeKey: `invoice-scan:${scanId}:${kind}`,
        severity: kind === 'ready' ? 'INFO' : 'CRITICAL',
      });
    } catch {
      this.logger.warn(`Could not record invoice scan notification: ${scanId}`);
    }
  }
}
