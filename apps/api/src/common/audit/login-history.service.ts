import { Injectable } from '@nestjs/common';
import { LoginStatus, Prisma } from '@prisma/client';

import { PrismaService } from '@/infrastructure/database/prisma.service';

export interface LoginHistoryFilter {
  tenantId?: string;
  email?: string;
  status?: LoginStatus;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

@Injectable()
export class LoginHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async record(params: {
    tenantId: string;
    userId?: string;
    email: string;
    status: LoginStatus;
    failureReason?: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    await this.prisma.loginHistory.create({
      data: {
        tenantId: params.tenantId,
        userId: params.userId ?? null,
        email: params.email,
        status: params.status,
        failureReason: params.failureReason ?? null,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
      },
    });
  }

  async list(filter: LoginHistoryFilter = {}) {
    const where: Prisma.LoginHistoryWhereInput = {};
    if (filter.tenantId) where.tenantId = filter.tenantId;
    if (filter.email) where.email = { contains: filter.email, mode: 'insensitive' };
    if (filter.status) where.status = filter.status;
    if (filter.from || filter.to) {
      where.createdAt = {};
      if (filter.from) where.createdAt.gte = new Date(filter.from);
      if (filter.to) where.createdAt.lte = new Date(filter.to);
    }

    const [items, total] = await Promise.all([
      this.prisma.loginHistory.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: filter.limit ?? 50,
        skip: filter.offset ?? 0,
      }),
      this.prisma.loginHistory.count({ where }),
    ]);

    return { items, total };
  }
}
