import {
  isReplayableOfflineCheckout,
  offlineQueue,
  type OfflineTransaction,
} from '@/modules/sales/services/offline-queue';

import { checkoutPos } from '../lib/checkout-api';

export interface OfflineCheckoutSyncResult {
  synced: number;
  failed: number;
  skippedIncomplete: number;
}

let inFlight: Promise<OfflineCheckoutSyncResult> | null = null;

function canAttempt(tx: OfflineTransaction): boolean {
  return isReplayableOfflineCheckout(tx);
}

async function runOfflineCheckoutSync(): Promise<OfflineCheckoutSyncResult> {
  const result: OfflineCheckoutSyncResult = { synced: 0, failed: 0, skippedIncomplete: 0 };
  const pending = await offlineQueue.getUnsynced();

  for (const tx of pending) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) break;
    if (!canAttempt(tx) || !tx.checkout) {
      result.skippedIncomplete += 1;
      continue;
    }

    try {
      await checkoutPos(tx.checkout.input, tx.checkout.baseCurrency, {
        tenantId: tx.tenantId && tx.tenantId !== 'offline' ? tx.tenantId : undefined,
      });
      await offlineQueue.markSynced(tx.id);
      result.synced += 1;
    } catch {
      result.failed += 1;
      try {
        await offlineQueue.incrementRetryCount(tx.id);
      } catch {
        // The original transaction remains pending; retry count is diagnostic only.
      }
    }
  }

  return result;
}

export async function syncOfflineCheckoutQueue(): Promise<OfflineCheckoutSyncResult> {
  if (inFlight) return inFlight;
  inFlight = runOfflineCheckoutSync();
  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}
