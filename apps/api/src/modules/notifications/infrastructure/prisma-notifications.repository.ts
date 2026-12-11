import { Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import { Notification } from '../domain/notification.entity';
import {
  NotificationFilters,
  NotificationInput,
  NotificationsRepository,
} from '../domain/notifications.repository.interface';

@Injectable()
export class PrismaNotificationsRepository implements NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(input: NotificationInput): Promise<Notification> {
    const data = {
      tenantId: input.tenantId,
      category: input.category,
      type: input.type,
      titleKey: input.titleKey,
      params: (input.params ?? {}) as any,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      actionRoute: input.actionRoute ?? null,
      dedupeKey: input.dedupeKey,
      severity: input.severity ?? 'WARNING',
      dueAt: input.dueAt ?? null,
      amount: input.amount ?? null,
      currency: input.currency ?? null,
    };

    const existing = await this.prisma.notification.findFirst({
      where: { tenantId: input.tenantId, dedupeKey: input.dedupeKey },
    });

    const row = existing
      ? await this.prisma.notification.update({ where: { id: existing.id }, data })
      : await this.prisma.notification.create({ data });
    return this.map(row);
  }

  async findAll(tenantId: string, filters: NotificationFilters) {
    const where = {
      tenantId,
      ...(filters.category ? { category: filters.category } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: filters.limit ?? 50,
        skip: filters.offset ?? 0,
      }),
      this.prisma.notification.count({ where }),
    ]);
    return { items: rows.map((row) => this.map(row)), total };
  }

  async findById(tenantId: string, id: string): Promise<Notification | null> {
    const row = await this.prisma.notification.findFirst({ where: { id, tenantId } });
    return row ? this.map(row) : null;
  }

  async markRead(tenantId: string, id: string, userId: string): Promise<Notification | null> {
    const row = await this.findById(tenantId, id);
    if (!row || !row.isUnread(userId)) return row;
    const updated = await this.prisma.notification.update({
      where: { id: row.data.id },
      data: {
        readByUserIds: { set: row.data.readByUserIds.filter((id) => id !== userId).concat(userId) },
      },
    });
    return this.map(updated);
  }

  async markAllRead(tenantId: string, userId: string): Promise<number> {
    const rows = await this.prisma.notification.findMany({
      where: { tenantId },
      select: { id: true, readByUserIds: true },
    });
    const pending = rows.filter((row) => !row.readByUserIds.includes(userId));
    await Promise.all(pending.map((row) => this.markRead(tenantId, row.id, userId)));
    return pending.length;
  }

  async countUnread(tenantId: string, userId: string): Promise<number> {
    const rows = await this.prisma.notification.findMany({
      where: { tenantId },
      select: { readByUserIds: true },
    });
    return rows.filter((row) => !row.readByUserIds.includes(userId)).length;
  }

  async deleteNotIn(
    tenantId: string,
    dedupeKeys: string[],
    dedupeKeyPrefixes: string[],
  ): Promise<number> {
    if (dedupeKeyPrefixes.length === 0) return 0;
    const result = await this.prisma.notification.deleteMany({
      where: {
        tenantId,
        AND: [
          { OR: dedupeKeyPrefixes.map((prefix) => ({ dedupeKey: { startsWith: prefix } })) },
          { dedupeKey: { notIn: dedupeKeys } },
        ],
      },
    });
    return result.count;
  }

  private map(row: any): Notification {
    return new Notification({
      id: row.id,
      tenantId: row.tenantId,
      category: row.category,
      type: row.type,
      titleKey: row.titleKey,
      params: (row.params ?? {}) as Record<string, unknown>,
      entityType: row.entityType,
      entityId: row.entityId,
      actionRoute: row.actionRoute,
      dedupeKey: row.dedupeKey,
      severity: row.severity,
      dueAt: row.dueAt,
      amount: row.amount,
      currency: row.currency,
      readByUserIds: row.readByUserIds ?? [],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
