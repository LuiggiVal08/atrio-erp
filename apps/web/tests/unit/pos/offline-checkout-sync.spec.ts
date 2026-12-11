import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { OfflineTransaction } from '@/modules/sales/services/offline-queue';

const mocks = vi.hoisted(() => ({
  checkoutPos: vi.fn(),
  getUnsynced: vi.fn(),
  markSynced: vi.fn(),
  incrementRetryCount: vi.fn(),
}));

vi.mock('@/modules/pos/lib/checkout-api', () => ({ checkoutPos: mocks.checkoutPos }));
vi.mock('@/modules/sales/services/offline-queue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/modules/sales/services/offline-queue')>();
  return {
    ...actual,
    offlineQueue: {
      getUnsynced: mocks.getUnsynced,
      markSynced: mocks.markSynced,
      incrementRetryCount: mocks.incrementRetryCount,
    },
  };
});

import { syncOfflineCheckoutQueue } from '@/modules/pos/services/offline-checkout-sync';

function checkoutTransaction(): OfflineTransaction {
  return {
    id: 'operation-1',
    tenantId: 'tenant-1',
    branchId: '',
    items: [],
    total: 116,
    paymentMethod: 'cash',
    createdAt: '2026-12-09T10:00:00.000Z',
    syncedAt: null,
    retryCount: 0,
    checkout: {
      baseCurrency: 'VES',
      input: {
        cashRegisterId: 'register-1',
        customerId: null,
        currency: 'VES',
        changeCurrency: 'VES',
        allocations: [{ method: 'cash', amount: 116, currency: 'VES', exchangeRate: 1 }],
        items: [{ productId: 'product-1', quantity: 1, unitPrice: 100 }],
        operationId: 'operation-1',
      },
    },
  };
}

describe('syncOfflineCheckoutQueue', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.checkoutPos.mockReset().mockResolvedValue({});
    mocks.getUnsynced.mockReset();
    mocks.markSynced.mockReset().mockResolvedValue(undefined);
    mocks.incrementRetryCount.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('replays complete current-POS checkouts and marks them synced, preserving incomplete legacy records', async () => {
    const complete = checkoutTransaction();
    const legacy = { ...checkoutTransaction(), id: 'legacy-1', checkout: undefined };
    mocks.getUnsynced.mockResolvedValue([complete, legacy]);

    await expect(syncOfflineCheckoutQueue()).resolves.toEqual({
      synced: 1,
      failed: 0,
      skippedIncomplete: 1,
    });

    expect(mocks.checkoutPos).toHaveBeenCalledWith(complete.checkout?.input, 'VES', {
      tenantId: 'tenant-1',
    });
    expect(mocks.checkoutPos).toHaveBeenCalledOnce();
    expect(mocks.markSynced).toHaveBeenCalledWith('operation-1');
    expect(mocks.markSynced).not.toHaveBeenCalledWith('legacy-1');
  });

  it('leaves failed transactions pending, increments retry count, and never marks them synced', async () => {
    const pending = checkoutTransaction();
    mocks.getUnsynced.mockResolvedValue([pending]);
    mocks.checkoutPos.mockRejectedValue(new Error('network'));

    await expect(syncOfflineCheckoutQueue()).resolves.toEqual({
      synced: 0,
      failed: 1,
      skippedIncomplete: 0,
    });
    expect(mocks.markSynced).not.toHaveBeenCalled();
    expect(mocks.incrementRetryCount).toHaveBeenCalledWith('operation-1');
  });

  it('shares an in-flight synchronization run', async () => {
    mocks.getUnsynced.mockResolvedValue([checkoutTransaction()]);
    let finish!: () => void;
    mocks.checkoutPos.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );

    const first = syncOfflineCheckoutQueue();
    const second = syncOfflineCheckoutQueue();
    await vi.waitFor(() => expect(mocks.checkoutPos).toHaveBeenCalledOnce());
    finish();
    await Promise.all([first, second]);
    expect(mocks.getUnsynced).toHaveBeenCalledOnce();
  });
});
