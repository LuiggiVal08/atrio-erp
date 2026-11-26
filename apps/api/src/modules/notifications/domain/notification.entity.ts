export type NotificationCategory = 'APPROVAL' | 'STOCK' | 'SYSTEM';
export type NotificationSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface NotificationData {
  id: string;
  tenantId: string;
  category: NotificationCategory;
  type: string;
  titleKey: string;
  params: Record<string, unknown>;
  entityType: string | null;
  entityId: string | null;
  actionRoute: string | null;
  dedupeKey: string;
  severity: NotificationSeverity;
  dueAt: Date | null;
  amount: number | null;
  currency: string | null;
  readByUserIds: string[];
  createdAt: Date;
  updatedAt?: Date;
}

export class Notification {
  constructor(public readonly data: NotificationData) {}

  isUnread(userId: string): boolean {
    return !this.data.readByUserIds.includes(userId);
  }

  markRead(userId: string): Notification {
    if (!this.isUnread(userId)) return this;
    return new Notification({
      ...this.data,
      readByUserIds: [...this.data.readByUserIds, userId],
    });
  }

  toJSON() {
    return {
      id: this.data.id,
      category: this.data.category,
      type: this.data.type,
      titleKey: this.data.titleKey,
      params: this.data.params,
      entityType: this.data.entityType,
      entityId: this.data.entityId,
      actionRoute: this.data.actionRoute,
      severity: this.data.severity,
      dueAt: this.data.dueAt,
      amount: this.data.amount,
      currency: this.data.currency,
      createdAt: this.data.createdAt,
      readByUserIds: this.data.readByUserIds,
    };
  }
}
