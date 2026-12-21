import { QueryClientProvider } from '@tanstack/react-query';
import axios from 'axios';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Toaster } from 'sileo';

import { useAuthStore } from '@/core/auth/store';
import { queryClient } from '@/core/lib/query-client';
import { useThemeStore } from '@/core/store/theme-store';
import api, { refreshAccessToken } from '@/shared/lib/api/client';
import { logger } from '@/shared/lib/logger';

interface AppProviderProps {
  children: React.ReactNode;
}

export function AppProvider({ children }: AppProviderProps) {
  const location = useLocation();
  const { mode } = useThemeStore();
  const systemDark =
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const toasterTheme = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  useEffect(() => {
    let lastActivitySentAt = 0;
    const recordActivity = () => {
      const { token, user } = useAuthStore.getState();
      if (!token) return;

      const timeoutMs = (user?.sessionTimeoutMinutes ?? 60) * 60_000;
      const throttleMs = Math.min(60_000, Math.max(10_000, timeoutMs / 2));
      const now = Date.now();
      if (now - lastActivitySentAt < throttleMs) return;
      lastActivitySentAt = now;
      // Best-effort heartbeat: expected to fail while the API restarts or the session expires.
      void api.post('/auth/activity', null, { timeout: 4000 }).catch(() => {});
    };

    window.addEventListener('pointerdown', recordActivity, { passive: true });
    window.addEventListener('keydown', recordActivity);
    window.addEventListener('wheel', recordActivity, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', recordActivity);
      window.removeEventListener('keydown', recordActivity);
      window.removeEventListener('wheel', recordActivity);
    };
  }, []);

  const token = useAuthStore((state) => state.token);
  useEffect(() => {
    if (!token) return;

    let expiresAt: number | undefined;
    try {
      const encodedPayload = token.split('.')[1];
      const base64 = encodedPayload.replace(/-/g, '+').replace(/_/g, '/');
      const paddedBase64 = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
      expiresAt = JSON.parse(window.atob(paddedBase64)).exp * 1000;
    } catch {
      return;
    }
    if (!Number.isFinite(expiresAt)) return;

    const timer = window.setTimeout(
      () => {
        void refreshAccessToken().catch((error: unknown) => {
          if (axios.isAxiosError(error) && error.response?.status === 401) {
            useAuthStore.getState().logout(false);
            return;
          }
          logger.error('[Auth] Scheduled token refresh failed', error);
        });
      },
      Math.max(0, expiresAt - Date.now() - 60_000),
    );

    return () => window.clearTimeout(timer);
  }, [token]);

  return (
    <QueryClientProvider client={queryClient}>
      <Toaster
        position={location.pathname === '/pos/sale' ? 'top-center' : 'bottom-right'}
        theme={toasterTheme}
        options={{
          fill: '#171717',
          roundness: 16,
          styles: { title: 'text-white!', description: 'text-white/75!' },
        }}
      />
      {children}
    </QueryClientProvider>
  );
}
