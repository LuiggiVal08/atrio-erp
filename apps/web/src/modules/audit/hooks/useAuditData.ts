import { useQuery } from '@tanstack/react-query';

import { listQueryOptions, txQueryOptions } from '@/core/lib/query-defaults';
import api from '@/shared/lib/api/client';

import type {
  ActivityItem,
  AuditLogItem,
  AuditQueryParams,
  LoginHistoryItem,
  Paginated,
  SystemEventItem,
} from '../types';

async function fetchList<T>(path: string, params: AuditQueryParams): Promise<Paginated<T>> {
  const response = await api.get(path, { params });
  const data = response.data?.data ?? response.data;
  return { items: data?.items ?? [], total: data?.total ?? 0 };
}

function baseOptions(resource: string, params: AuditQueryParams, enabled: boolean) {
  return {
    enabled,
    queryKey: ['audit', resource, params] as const,
    ...listQueryOptions(txQueryOptions()),
  };
}

export function useAuditLogs(params: AuditQueryParams, enabled: boolean) {
  return useQuery({
    ...baseOptions('logs', params, enabled),
    queryFn: () => fetchList<AuditLogItem>('/admin/audit-logs', params),
  });
}

export function useActivityFeed(params: AuditQueryParams, enabled: boolean) {
  return useQuery({
    ...baseOptions('activity', params, enabled),
    queryFn: () => fetchList<ActivityItem>('/admin/audit-logs/activity', params),
  });
}

export function useLoginHistory(params: AuditQueryParams, enabled: boolean) {
  return useQuery({
    ...baseOptions('logins', params, enabled),
    queryFn: () => fetchList<LoginHistoryItem>('/admin/audit-logs/login-history', params),
  });
}

export function useSystemEvents(params: AuditQueryParams, enabled: boolean) {
  return useQuery({
    ...baseOptions('events', params, enabled),
    queryFn: () => fetchList<SystemEventItem>('/admin/audit-logs/system-events', params),
  });
}
