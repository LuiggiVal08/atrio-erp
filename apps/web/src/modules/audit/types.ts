export interface AuditLogItem {
  id: string;
  entityType: string;
  entityId: string | null;
  resource: string | null;
  action: string;
  before: unknown;
  after: unknown;
  userId: string;
  tenantId: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface LoginHistoryItem {
  id: string;
  tenantId: string;
  userId: string | null;
  email: string;
  status: 'SUCCESS' | 'FAILED' | 'LOCKED';
  failureReason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface SystemEventItem {
  id: string;
  tenantId: string;
  severity: 'INFO' | 'WARN' | 'ERROR';
  source: string;
  type: string;
  message: string;
  metadata: unknown;
  createdAt: string;
}

export interface ActivityItem {
  id: string;
  sourceId: string;
  kind: 'AUDIT' | 'LOGIN' | 'SYSTEM';
  type: string;
  title: string;
  description: string;
  actor: string | null;
  severity: string | null;
  metadata: unknown;
  createdAt: string;
}

export type AuditTab = 'logs' | 'activity' | 'logins' | 'events';

export type DetailItem = AuditLogItem | LoginHistoryItem | SystemEventItem | ActivityItem;

export interface AuditFilters {
  tenantId?: string;
  from?: string;
  to?: string;
  action?: string;
  entityType?: string;
  email?: string;
  status?: string;
  severity?: string;
  source?: string;
  search?: string;
  kind?: string;
}

export interface AuditQueryParams extends AuditFilters {
  limit: number;
  offset: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
}
