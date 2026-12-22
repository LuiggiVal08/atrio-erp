import { Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import {
  CreateInvoiceFileInput,
  InvoiceFileRecord,
  InvoiceFilesRepository,
} from '../domain/invoice-file.repository.interface';

@Injectable()
export class PrismaInvoiceFilesRepository implements InvoiceFilesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateInvoiceFileInput): Promise<InvoiceFileRecord> {
    const row = await this.prisma.file.create({
      data: {
        tenantId: input.tenantId,
        originalName: input.originalName,
        storageKey: input.storageKey,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        checksumSha256: input.checksumSha256,
        uploadedById: input.uploadedById,
      },
    });
    return this.map(row);
  }

  async findById(tenantId: string, id: string): Promise<InvoiceFileRecord | null> {
    const row = await this.prisma.file.findFirst({ where: { id, tenantId, deletedAt: null } });
    return row ? this.map(row) : null;
  }

  private map(row: any): InvoiceFileRecord {
    return {
      id: row.id,
      tenantId: row.tenantId,
      originalName: row.originalName,
      storageKey: row.storageKey,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      checksumSha256: row.checksumSha256,
      uploadedById: row.uploadedById,
    };
  }
}
