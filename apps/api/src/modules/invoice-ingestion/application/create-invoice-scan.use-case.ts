import { createHash, randomUUID } from 'crypto';

import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';

import {
  INVOICE_FILES_REPOSITORY,
  InvoiceFilesRepository,
} from '../domain/invoice-file.repository.interface';
import { InvoiceScan, InvoiceScanSourceType } from '../domain/invoice-scan.entity';
import {
  INVOICE_SCANS_REPOSITORY,
  InvoiceScanRepository,
} from '../domain/invoice-scan.repository.interface';
import { InvoiceStorageService } from '../infrastructure/invoice-storage.service';

const ALLOWED_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MAX_FILE_BYTES = 10 * 1024 * 1024;

export interface CreateInvoiceScanCommand {
  tenantId: string;
  userId: string;
  sourceType?: InvoiceScanSourceType;
  file: {
    originalName: string;
    mimeType: string;
    size: number;
    buffer: Buffer;
  };
}

@Injectable()
export class CreateInvoiceScanUseCase {
  constructor(
    @Inject(INVOICE_SCANS_REPOSITORY)
    private readonly scans: InvoiceScanRepository,
    @Inject(INVOICE_FILES_REPOSITORY)
    private readonly files: InvoiceFilesRepository,
    private readonly storage: InvoiceStorageService,
    @InjectQueue('invoice-scan') private readonly queue: Queue,
  ) {}

  async execute(command: CreateInvoiceScanCommand): Promise<InvoiceScan> {
    const { tenantId, userId, file } = command;

    const extension = ALLOWED_MIME[file.mimeType];
    if (!extension) {
      throw new BadRequestException('Unsupported file type. Use PDF, JPEG, PNG or WEBP.');
    }
    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      throw new BadRequestException('File must be between 1 byte and 10 MB.');
    }

    const checksum = createHash('sha256').update(file.buffer).digest('hex');
    const dedupeKey = `invoice-scan:${checksum}`;

    const existing = await this.scans.findByDedupeKey(tenantId, dedupeKey);
    if (existing) {
      return existing;
    }

    const storageKey = `scans/${tenantId}/${randomUUID()}.${extension}`;
    await this.storage.upload(tenantId, storageKey, file.buffer, {
      'Content-Type': file.mimeType,
    });

    const storedFile = await this.files.create({
      tenantId,
      originalName: file.originalName,
      storageKey,
      mimeType: file.mimeType,
      sizeBytes: BigInt(file.size),
      checksumSha256: checksum,
      uploadedById: userId,
    });

    let scan: InvoiceScan;
    try {
      scan = await this.scans.create({
        tenantId,
        fileId: storedFile.id,
        createdById: userId,
        dedupeKey,
        sourceType: command.sourceType ?? 'INVOICE',
      });
    } catch (error: any) {
      // Concurrent upload with same content: unique (tenantId, dedupeKey) wins.
      if (error?.code === 'P2002') {
        const raced = await this.scans.findByDedupeKey(tenantId, dedupeKey);
        if (raced) {
          await this.storage.delete(tenantId, storageKey).catch(() => undefined);
          return raced;
        }
      }
      throw error;
    }

    try {
      await this.queue.add(
        'scan',
        { scanId: scan.data.id, tenantId },
        {
          jobId: `invoice-scan-${scan.data.id}`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not enqueue scan';
      await this.scans.update(tenantId, scan.data.id, {
        status: 'FAILED',
        error: message,
      });
      throw error;
    }

    return scan;
  }
}
