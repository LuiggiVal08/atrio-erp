import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom/vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '@/core/hooks/useNotifications';
import { useTenantStore } from '@/core/tenant/store';
import api from '@/shared/lib/api/client';

vi.mock('@/shared/lib/api/client', () => ({
  default: { get: vi.fn(), patch: vi.fn() },
}));

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

beforeEach(() => {
  vi.resetAllMocks();
  useTenantStore.getState().setActiveTenant('tenant-1');
  vi.mocked(api.get).mockResolvedValue({ data: { items: [], total: 0, unread: 0 } } as any);
  vi.mocked(api.patch).mockResolvedValue({ data: { updated: 1 } } as any);
});

describe('notification hooks', () => {
  it('fetches tenant-scoped notifications with a stable query key', async () => {
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useNotifications(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith(
      '/notifications',
      expect.objectContaining({
        params: { limit: 50 },
      }),
    );
    expect(client.getQueryData(['notifications', 'tenant-1', 'ALL', 50])).toEqual({
      items: [],
      total: 0,
      unread: 0,
    });
  });

  it('marks one notification as read and invalidates the feed', async () => {
    const { client, wrapper } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useMarkNotificationRead(), { wrapper });

    await result.current.mutateAsync('n-1');

    expect(api.patch).toHaveBeenCalledWith('/notifications/n-1/read');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['notifications'] });
  });

  it('marks all notifications as read', async () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useMarkAllNotificationsRead(), { wrapper });

    await result.current.mutateAsync();

    expect(api.patch).toHaveBeenCalledWith('/notifications/read-all');
  });
});
