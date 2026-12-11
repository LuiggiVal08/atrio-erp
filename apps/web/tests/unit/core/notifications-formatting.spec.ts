import { describe, expect, it } from 'vitest';

import {
  formatNotificationTitle,
  groupNotificationsByPeriod,
  summarizeApprovals,
} from '@/core/notifications/format';
import type { NotificationItem } from '@/core/notifications/types';

const now = new Date('2026-11-23T15:00:00.000Z');

const item = (overrides: Partial<NotificationItem> = {}): NotificationItem => ({
  id: 'n-1',
  category: 'APPROVAL',
  type: 'approval.purchase-order',
  titleKey: 'approval.purchaseOrder',
  params: { document: 'OC-001' },
  entityType: 'document',
  entityId: 'd-1',
  actionRoute: '/purchasing',
  severity: 'WARNING',
  dueAt: null,
  amount: 100,
  currency: 'VES',
  createdAt: '2026-11-23T07:52:00.000Z',
  read: false,
  ...overrides,
});

describe('notification formatting', () => {
  it('groups items into TODAY and EARLIER without empty groups', () => {
    const groups = groupNotificationsByPeriod(
      [item({ id: 'older', createdAt: '2026-11-03T10:00:00.000Z' }), item({ id: 'today' })],
      now,
    );

    expect(groups.map((group) => group.key)).toEqual(['today', 'earlier']);
    expect(groups[0].items[0].id).toBe('today');
    expect(groups[1].items[0].id).toBe('older');
  });

  it('summarizes approvals due today and later this week', () => {
    const summary = summarizeApprovals(
      [
        item({ id: 'a', amount: 100, dueAt: '2026-11-23T18:00:00.000Z' }),
        item({ id: 'b', amount: 50.5, dueAt: '2026-11-26T18:00:00.000Z', currency: 'USD' }),
        item({ id: 'c', amount: 10, dueAt: '2026-12-20T18:00:00.000Z' }),
        item({ id: 'd', category: 'STOCK', amount: 999 }),
      ],
      now,
    );

    expect(summary).toMatchObject({ count: 3, today: 1, laterThisWeek: 1, amount: 160.5 });
  });

  it('interpolates message params into the translated title', () => {
    const title = formatNotificationTitle((key) => `translated:${key}`, item());
    expect(title).toBe('translated:notifications.types.approval.purchaseOrder (OC-001)');
  });

  it('renders unknown params as an empty string', () => {
    const title = formatNotificationTitle(
      () => 'Stock bajo: {product}',
      item({
        titleKey: 'stock.low',
        params: {},
      }),
    );
    expect(title).toBe('Stock bajo: ');
  });
});
