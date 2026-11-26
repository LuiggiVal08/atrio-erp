import { Notification } from '../../../src/modules/notifications/domain/notification.entity';

const baseData = {
  id: 'n-1',
  tenantId: 't-1',
  category: 'APPROVAL' as const,
  type: 'approval.purchase-order',
  titleKey: 'approval.purchaseOrder',
  params: { document: 'OC-001' },
  entityType: 'document',
  entityId: 'd-1',
  actionRoute: '/purchasing',
  dedupeKey: 'approval:d-1',
  severity: 'WARNING' as const,
  dueAt: null,
  amount: 100,
  currency: 'VES',
  readByUserIds: [] as string[],
  createdAt: new Date('2026-11-23T08:00:00.000Z'),
};

describe('Notification', () => {
  it('is unread for a user that has not read it', () => {
    const notification = new Notification(baseData);
    expect(notification.isUnread('u-1')).toBe(true);
  });

  it('marks as read without mutating the original and is idempotent', () => {
    const notification = new Notification(baseData);
    const read = notification.markRead('u-1');

    expect(read.isUnread('u-1')).toBe(false);
    expect(notification.isUnread('u-1')).toBe(true);
    expect(read.markRead('u-1')).toBe(read);
    expect(read.markRead('u-2').data.readByUserIds).toEqual(['u-1', 'u-2']);
  });

  it('serializes the fields required by the popover', () => {
    const read = new Notification(baseData).markRead('u-1');
    expect(read.toJSON()).toMatchObject({
      id: 'n-1',
      category: 'APPROVAL',
      type: 'approval.purchase-order',
      titleKey: 'approval.purchaseOrder',
      params: { document: 'OC-001' },
      actionRoute: '/purchasing',
      severity: 'WARNING',
      amount: 100,
      currency: 'VES',
      readByUserIds: ['u-1'],
    });
  });
});
