import { Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import { InvoiceScan } from '../domain/invoice-scan.entity';
import {
  CreateInvoiceScanInput,
  InvoiceScanFilters,
  InvoiceScanRepository,
  UpdateInvoiceScanInput,
} from '../domain/invoice-scan.repository.interface';

@Injectable()
export class PrismaInvoiceScanRepository implements InvoiceScanRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateInvoiceScanInput): Promise<InvoiceScan> {
    const row = await this.prisma.invoiceScan.create({
      data: {
        tenantId: input.tenantId,
        fileId: input.fileId,
        createdById: input.createdById,
        dedupeKey: input.dedupeKey,
        sourceType: input.sourceType ?? 'INVOICE',
      },
    });
    return this.map(row);
  }

  async findById(tenantId: string, id: string): Promise<InvoiceScan | null> {
    const row = await this.prisma.invoiceScan.findFirst({ where: { id, tenantId, deletedAt: null } });
    return row ? this.map(row) : null;
  }

  async findByDedupeKey(tenantId: string, dedupeKey: string): Promise<InvoiceScan | null> {
    const row = await this.prisma.invoiceScan.findFirst({
      where: { tenantId, dedupeKey, deletedAt: null },
    });
    return row ? this.map(row) : null;
  }

  async update(
    tenantId: string,
    id: string,
    data: UpdateInvoiceScanInput,
  ): Promise<InvoiceScan> {
    const existing = await this.prisma.invoiceScan.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new Error('Invoice scan not found for tenant');
    }

    const row = await this.prisma.invoiceScan.update({
      where: { id },
      data: {
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.provider !== undefined ? { provider: data.provider } : {}),
        ...(data.model !== undefined ? { model: data.model } : {}),
        ...(data.rawExtraction !== undefined
          ? { rawExtraction: data.rawExtraction as any }
          : {}),
        ...(data.normalizedDraft !== undefined
          ? { normalizedDraft: data.normalizedDraft as any }
          : {}),
        ...(data.confidence !== undefined ? { confidence: data.confidence } : {}),
        ...(data.error !== undefined ? { error: data.error } : {}),
        ...(data.appliedDocumentId !== undefined
          ? { appliedDocumentId: data.appliedDocumentId }
          : {}),
      },
    });
    return this.map(row);
  }

  async list(tenantId: string, filters: InvoiceScanFilters) {
    const where = {
      tenantId,
      deletedAt: null,
      ...(filters.status ? { status: filters.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.invoiceScan.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: filters.limit ?? 20,
        skip: filters.offset ?? 0,
      }),
      this.prisma.invoiceScan.count({ where }),
    ]);
    return { items: rows.map((row) => this.map(row)), total };
  }

  private map(row: any): InvoiceScan {
    return new InvoiceScan({
      id: row.id,
      tenantId: row.tenantId,
      fileId: row.fileId,
      status: row.status,
      sourceType: row.sourceType,
      provider: row.provider ?? null,
      model: row.model ?? null,
      rawExtraction: (row.rawExtraction ?? null) as Record<string, unknown> | null,
      normalizedDraft: (row.normalizedDraft ?? null) as Record<string, unknown> | null,
      confidence: row.confidence ?? null,
      error: row.error ?? null,
      dedupeKey: row.dedupeKey,
      appliedDocumentId: row.appliedDocumentId ?? null,
      createdById: row.createdById,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
