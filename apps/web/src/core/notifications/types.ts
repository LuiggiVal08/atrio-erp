export type NotificationCategory = 'APPROVAL' | 'STOCK' | 'SYSTEM';
export type NotificationSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  type: string;
  titleKey: string;
  params: Record<string, string | number | null>;
  entityType: string | null;
  entityId: string | null;
  actionRoute: string | null;
  severity: NotificationSeverity;
  dueAt: string | null;
  amount: number | null;
  currency: string | null;
  createdAt: string;
  read: boolean;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  total: number;
  unread: number;
}
