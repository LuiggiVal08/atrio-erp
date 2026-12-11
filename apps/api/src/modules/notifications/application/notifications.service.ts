import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { Notification } from '../domain/notification.entity';
import {
  NOTIFICATIONS_REPOSITORY,
  NotificationFilters,
  NotificationInput,
  NotificationsRepository,
} from '../domain/notifications.repository.interface';

@Injectable()
export class NotificationsService {
  constructor(
    @Inject(NOTIFICATIONS_REPOSITORY)
    private readonly repository: NotificationsRepository,
  ) {}

  async list(tenantId: string, userId: string, filters: NotificationFilters) {
    const [{ items, total }, unread] = await Promise.all([
      this.repository.findAll(tenantId, filters),
      this.repository.countUnread(tenantId, userId),
    ]);

    return {
      items: items.map((item) => ({ ...item.toJSON(), read: !item.isUnread(userId) })),
      total,
      unread,
    };
  }

  async markRead(tenantId: string, id: string, userId: string) {
    const updated = await this.repository.markRead(tenantId, id, userId);
    if (!updated) throw new NotFoundException('Notification not found');
    return updated.toJSON();
  }

  async markAllRead(tenantId: string, userId: string) {
    return { updated: await this.repository.markAllRead(tenantId, userId) };
  }

  async record(input: NotificationInput): Promise<Notification> {
    return this.repository.upsert(input);
  }

  async removeStale(tenantId: string, dedupeKeys: string[], dedupeKeyPrefixes: string[]) {
    return { removed: await this.repository.deleteNotIn(tenantId, dedupeKeys, dedupeKeyPrefixes) };
  }
}
