import { useCallback, useEffect, useState } from 'react';

import { syncOfflineCheckoutQueue } from '@/modules/pos/services/offline-checkout-sync';
import { isReplayableOfflineCheckout, offlineQueue } from '@/modules/sales/services/offline-queue';

const SYNC_CHECK_INTERVAL_MS = 5_000;

export type SyncStatus = 'checking' | 'synced' | 'pending' | 'offline' | 'unavailable';

export interface SyncSnapshot {
  status: SyncStatus;
  pendingCount: number;
  incompleteCount: number;
}

export interface SyncState extends SyncSnapshot {
  discardIncomplete: () => Promise<void>;
}

export function useSyncStatus(isOnline: boolean): SyncState {
  const [snapshot, setSnapshot] = useState<SyncSnapshot>({
    status: 'checking',
    pendingCount: 0,
    incompleteCount: 0,
  });

  const checkPending = useCallback(async () => {
    try {
      if (isOnline) await syncOfflineCheckoutQueue();
      const pending = await offlineQueue.getUnsynced();
      const pendingCount = pending.length;
      const incompleteCount = pending.filter((tx) => !isReplayableOfflineCheckout(tx)).length;
      setSnapshot({
        pendingCount,
        incompleteCount,
        status: !isOnline ? 'offline' : pendingCount > 0 ? 'pending' : 'synced',
      });
    } catch {
      setSnapshot((current) => ({
        ...current,
        status: !isOnline ? 'offline' : 'unavailable',
      }));
    }
  }, [isOnline]);

  useEffect(() => {
    void checkPending();
    const interval = window.setInterval(() => {
      void checkPending();
    }, SYNC_CHECK_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [checkPending]);

  const discardIncomplete = useCallback(async () => {
    await offlineQueue.clearIncomplete();
    await checkPending();
  }, [checkPending]);

  return { ...snapshot, discardIncomplete };
}
