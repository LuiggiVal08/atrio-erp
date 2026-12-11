import { Notification, NotificationCategory, NotificationSeverity } from './notification.entity';

export const NOTIFICATIONS_REPOSITORY = 'NOTIFICATIONS_REPOSITORY';

export interface NotificationInput {
  tenantId: string;
  category: NotificationCategory;
  type: string;
  titleKey: string;
  params?: Record<string, unknown>;
  entityType?: string | null;
  entityId?: string | null;
  actionRoute?: string | null;
  dedupeKey: string;
  severity?: NotificationSeverity;
  dueAt?: Date | null;
  amount?: number | null;
  currency?: string | null;
}

export interface NotificationFilters {
  category?: NotificationCategory;
  limit?: number;
  offset?: number;
}

export interface NotificationsRepository {
  upsert(input: NotificationInput): Promise<Notification>;
  findAll(
    tenantId: string,
    filters: NotificationFilters,
  ): Promise<{ items: Notification[]; total: number }>;
  findById(tenantId: string, id: string): Promise<Notification | null>;
  markRead(tenantId: string, id: string, userId: string): Promise<Notification | null>;
  markAllRead(tenantId: string, userId: string): Promise<number>;
  countUnread(tenantId: string, userId: string): Promise<number>;
  deleteNotIn(tenantId: string, dedupeKeys: string[], dedupeKeyPrefixes: string[]): Promise<number>;
}
