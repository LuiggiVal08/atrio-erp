import { Injectable } from '@nestjs/common';
import { Prisma, SystemEventSeverity } from '@prisma/client';

import { PrismaService } from '@/infrastructure/database/prisma.service';

export interface SystemEventFilter {
  tenantId?: string;
  severity?: SystemEventSeverity;
  source?: string;
  search?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

@Injectable()
export class SystemEventService {
  constructor(private readonly prisma: PrismaService) {}

  async record(params: {
    tenantId: string;
    severity: SystemEventSeverity;
    source: string;
    type: string;
    message: string;
    metadata?: Prisma.InputJsonValue;
  }) {
    await this.prisma.systemEvent.create({
      data: {
        tenantId: params.tenantId,
        severity: params.severity,
        source: params.source,
        type: params.type,
        message: params.message,
        metadata: params.metadata ?? Prisma.JsonNull,
      },
    });
  }

  async list(filter: SystemEventFilter = {}) {
    const where: Prisma.SystemEventWhereInput = {};
    if (filter.tenantId) where.tenantId = filter.tenantId;
    if (filter.severity) where.severity = filter.severity;
    if (filter.source) where.source = { contains: filter.source, mode: 'insensitive' };
    if (filter.search) {
      where.OR = [
        { message: { contains: filter.search, mode: 'insensitive' } },
        { type: { contains: filter.search, mode: 'insensitive' } },
      ];
    }
    if (filter.from || filter.to) {
      where.createdAt = {};
      if (filter.from) where.createdAt.gte = new Date(filter.from);
      if (filter.to) where.createdAt.lte = new Date(filter.to);
    }

    const [items, total] = await Promise.all([
      this.prisma.systemEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: filter.limit ?? 50,
        skip: filter.offset ?? 0,
      }),
      this.prisma.systemEvent.count({ where }),
    ]);

    return { items, total };
  }
}
