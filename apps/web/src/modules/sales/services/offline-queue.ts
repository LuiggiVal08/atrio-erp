import type { CheckoutInput } from '@/modules/pos/lib/checkout-api';

export interface OfflineCheckout {
  input: CheckoutInput;
  baseCurrency: string;
}

export interface OfflineTransaction {
  id: string;
  tenantId: string;
  branchId: string;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }>;
  total: number;
  paymentMethod: string;
  createdAt: string;
  syncedAt: string | null;
  retryCount: number;
  /** Full current-POS checkout. Legacy or incomplete records remain pending for manual review. */
  checkout?: OfflineCheckout;
}

export function isReplayableOfflineCheckout(tx: Pick<OfflineTransaction, 'checkout'>): boolean {
  const checkout = tx.checkout;
  const input = checkout?.input;
  if (!checkout?.baseCurrency || !input?.operationId || !input.cashRegisterId) return false;
  if (!Array.isArray(input.items) || input.items.length === 0) return false;
  if (!Array.isArray(input.allocations) || input.allocations.length === 0) return false;
  const itemsAreValid = input.items.every(
    (item) => Boolean(item.productId) && Number.isFinite(item.quantity) && item.quantity > 0,
  );
  const allocationsAreValid = input.allocations.every(
    (allocation) =>
      Boolean(allocation.method && allocation.currency) &&
      Number.isFinite(allocation.amount) &&
      allocation.amount > 0,
  );
  return itemsAreValid && allocationsAreValid;
}

const DB_NAME = 'atrio-pos-offline';
const DB_VERSION = 1;
const STORE_NAME = 'transactions';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDb();
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

function promisifyRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const offlineQueue = {
  async save(tx: OfflineTransaction): Promise<void> {
    if (!isReplayableOfflineCheckout(tx)) {
      throw new Error('No se puede encolar una venta sin checkout POS completo y reproducible.');
    }
    await withDb(async (db) => {
      const tx_ = db.transaction(STORE_NAME, 'readwrite');
      const store = tx_.objectStore(STORE_NAME);
      await promisifyRequest(store.add(tx));
    });
  },

  async getAll(): Promise<OfflineTransaction[]> {
    return withDb(async (db) => {
      const tx_ = db.transaction(STORE_NAME, 'readonly');
      const store = tx_.objectStore(STORE_NAME);
      return promisifyRequest(store.getAll());
    });
  },

  async getById(id: string): Promise<OfflineTransaction | undefined> {
    return withDb(async (db) => {
      const tx_ = db.transaction(STORE_NAME, 'readonly');
      const store = tx_.objectStore(STORE_NAME);
      return promisifyRequest(store.get(id));
    });
  },

  async getUnsynced(): Promise<OfflineTransaction[]> {
    const all = await this.getAll();
    return all.filter((tx) => tx.syncedAt === null);
  },

  async incrementRetryCount(id: string): Promise<void> {
    await withDb(async (db) => {
      const tx_ = db.transaction(STORE_NAME, 'readwrite');
      const store = tx_.objectStore(STORE_NAME);
      const record = await promisifyRequest(store.get(id));
      if (record) {
        record.retryCount = (record.retryCount ?? 0) + 1;
        await promisifyRequest(store.put(record));
      }
    });
  },

  async markSynced(id: string): Promise<void> {
    await withDb(async (db) => {
      const tx_ = db.transaction(STORE_NAME, 'readwrite');
      const store = tx_.objectStore(STORE_NAME);
      const record = await promisifyRequest(store.get(id));
      if (record) {
        record.syncedAt = new Date().toISOString();
        await promisifyRequest(store.put(record));
      }
    });
  },

  async remove(id: string): Promise<void> {
    await withDb(async (db) => {
      const tx_ = db.transaction(STORE_NAME, 'readwrite');
      const store = tx_.objectStore(STORE_NAME);
      await promisifyRequest(store.delete(id));
    });
  },

  async clearIncomplete(): Promise<void> {
    const all = await this.getAll();
    for (const tx of all) {
      if (tx.syncedAt === null && !isReplayableOfflineCheckout(tx)) await this.remove(tx.id);
    }
  },

  async clearSynced(): Promise<void> {
    const all = await this.getAll();
    const synced = all.filter((tx) => tx.syncedAt !== null);
    for (const tx of synced) {
      await this.remove(tx.id);
    }
  },

  async clear(): Promise<void> {
    await withDb(async (db) => {
      const tx_ = db.transaction(STORE_NAME, 'readwrite');
      const store = tx_.objectStore(STORE_NAME);
      await promisifyRequest(store.clear());
    });
  },
};
