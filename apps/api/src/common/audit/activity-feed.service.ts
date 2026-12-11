import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '@/infrastructure/database/prisma.service';

export type ActivityKind = 'AUDIT' | 'LOGIN' | 'SYSTEM';

export interface ActivityItem {
  id: string;
  sourceId: string;
  kind: ActivityKind;
  type: string;
  title: string;
  description: string;
  actor: string | null;
  severity: string | null;
  metadata: unknown;
  createdAt: Date;
}

export interface ActivityFeedFilter {
  tenantId?: string;
  kind?: ActivityKind;
  search?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

const MAX_SCAN = 500;

@Injectable()
export class ActivityFeedService {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: ActivityFeedFilter = {}) {
    const limit = filter.limit ?? 50;
    const offset = filter.offset ?? 0;
    const take = Math.min(offset + limit, MAX_SCAN);

    const createdAtFilter: Prisma.DateTimeFilter = {};
    if (filter.from) createdAtFilter.gte = new Date(filter.from);
    if (filter.to) createdAtFilter.lte = new Date(filter.to);
    const dateRange = filter.from || filter.to ? { createdAt: createdAtFilter } : {};
    const matchesSearch = (text: string) =>
      !filter.search || text.toLowerCase().includes(filter.search.toLowerCase());

    const [audit, logins, events] = await Promise.all([
      !filter.kind || filter.kind === 'AUDIT'
        ? Promise.all([
            this.prisma.auditLog.findMany({
              where: { ...(filter.tenantId ? { tenantId: filter.tenantId } : {}), ...dateRange },
              orderBy: { createdAt: 'desc' },
              take,
            }),
            this.prisma.auditLog.count({
              where: { ...(filter.tenantId ? { tenantId: filter.tenantId } : {}), ...dateRange },
            }),
          ])
        : Promise.resolve([[], 0] as const),
      !filter.kind || filter.kind === 'LOGIN'
        ? Promise.all([
            this.prisma.loginHistory.findMany({
              where: { ...(filter.tenantId ? { tenantId: filter.tenantId } : {}), ...dateRange },
              orderBy: { createdAt: 'desc' },
              take,
            }),
            this.prisma.loginHistory.count({
              where: { ...(filter.tenantId ? { tenantId: filter.tenantId } : {}), ...dateRange },
            }),
          ])
        : Promise.resolve([[], 0] as const),
      !filter.kind || filter.kind === 'SYSTEM'
        ? Promise.all([
            this.prisma.systemEvent.findMany({
              where: { ...(filter.tenantId ? { tenantId: filter.tenantId } : {}), ...dateRange },
              orderBy: { createdAt: 'desc' },
              take,
            }),
            this.prisma.systemEvent.count({
              where: { ...(filter.tenantId ? { tenantId: filter.tenantId } : {}), ...dateRange },
            }),
          ])
        : Promise.resolve([[], 0] as const),
    ]);

    const auditItems: ActivityItem[] = audit[0]
      .map((row) => ({
        id: `audit:${row.id}`,
        sourceId: row.id,
        kind: 'AUDIT' as const,
        type: String(row.action),
        title: `${row.entityType} · ${row.action}`,
        description: row.resource ?? row.entityId ?? '',
        actor: row.userId,
        severity: null,
        metadata: {
          before: row.before,
          after: row.after,
          entityType: row.entityType,
          entityId: row.entityId,
        },
        createdAt: row.createdAt,
      }))
      .filter((item) => matchesSearch(`${item.title} ${item.description}`));

    const loginItems: ActivityItem[] = logins[0]
      .map((row) => ({
        id: `login:${row.id}`,
        sourceId: row.id,
        kind: 'LOGIN' as const,
        type: String(row.status),
        title: `Login · ${row.status}`,
        description: row.email,
        actor: row.userId ?? row.email,
        severity: row.status === 'SUCCESS' ? 'INFO' : 'WARN',
        metadata: {
          failureReason: row.failureReason,
          ipAddress: row.ipAddress,
          userAgent: row.userAgent,
        },
        createdAt: row.createdAt,
      }))
      .filter((item) => matchesSearch(`${item.title} ${item.description}`));

    const systemItems: ActivityItem[] = events[0]
      .map((row) => ({
        id: `system:${row.id}`,
        sourceId: row.id,
        kind: 'SYSTEM' as const,
        type: row.type,
        title: `${row.severity} · ${row.type}`,
        description: row.message,
        actor: null,
        severity: String(row.severity),
        metadata: { source: row.source, metadata: row.metadata },
        createdAt: row.createdAt,
      }))
      .filter((item) => matchesSearch(`${item.title} ${item.description}`));

    const merged = [...auditItems, ...loginItems, ...systemItems].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );

    const counted = audit[1] + logins[1] + events[1];
    return {
      items: merged.slice(offset, offset + limit),
      total: filter.search ? merged.length : counted,
    };
  }
}
