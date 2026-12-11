import { useEffect, useState } from 'react';

import api from '@/shared/lib/api/client';

const PING_INTERVAL_MS = 15_000;
const PING_TIMEOUT_MS = 5_000;

function hasHttpResponse(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    Boolean((error as { response?: unknown }).response)
  );
}

export function useNetworkLatency(isOnline: boolean): number | null {
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (!isOnline) {
      setLatencyMs(null);
      return () => {
        cancelled = true;
      };
    }

    const measure = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!cancelled) setLatencyMs(null);
        return;
      }

      const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      try {
        await api.get('/health', { timeout: PING_TIMEOUT_MS });
        if (!cancelled) {
          const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
          setLatencyMs(Math.max(0, Math.round(endedAt - startedAt)));
        }
      } catch (error) {
        if (!cancelled) {
          if (hasHttpResponse(error)) {
            const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
            setLatencyMs(Math.max(0, Math.round(endedAt - startedAt)));
          } else {
            setLatencyMs(null);
          }
        }
      }
    };

    void measure();
    const interval = window.setInterval(() => {
      void measure();
    }, PING_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isOnline]);

  return latencyMs;
}
