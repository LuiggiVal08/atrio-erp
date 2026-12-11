import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { txQueryOptions } from '@/core/lib/query-defaults';
import type { NotificationCategory, NotificationListResponse } from '@/core/notifications/types';
import { useTenantStore } from '@/core/tenant/store';
import api from '@/shared/lib/api/client';

const NOTIFICATIONS_KEY = ['notifications'];

export function useNotifications(
  options: { category?: NotificationCategory; limit?: number } = {},
) {
  const tenantId = useTenantStore((state) => state.activeTenantId);
  const limit = options.limit ?? 50;
  const category = options.category ?? 'ALL';

  return useQuery<NotificationListResponse>({
    queryKey: [...NOTIFICATIONS_KEY, tenantId, category, limit],
    queryFn: async ({ signal }) => {
      const params: Record<string, string | number> = { limit };
      if (options.category) params.category = options.category;
      return (await api.get('/notifications', { signal, params })).data;
    },
    enabled: !!tenantId,
    ...txQueryOptions(),
    refetchInterval: 60_000,
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await api.patch(`/notifications/${id}/read`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api.patch('/notifications/read-all')).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
}
