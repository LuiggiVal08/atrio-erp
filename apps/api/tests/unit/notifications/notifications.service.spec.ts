import { NotFoundException } from '@nestjs/common';

import { NotificationsService } from '../../../src/modules/notifications/application/notifications.service';
import { Notification } from '../../../src/modules/notifications/domain/notification.entity';

const notification = (id: string, readByUserIds: string[] = []) =>
  new Notification({
    id,
    tenantId: 't-1',
    category: 'APPROVAL',
    type: 'approval.purchase-order',
    titleKey: 'approval.purchaseOrder',
    params: {},
    entityType: 'document',
    entityId: id,
    actionRoute: '/purchasing',
    dedupeKey: `approval:${id}`,
    severity: 'WARNING',
    dueAt: null,
    amount: null,
    currency: null,
    readByUserIds,
    createdAt: new Date('2026-11-23T08:00:00.000Z'),
  });

describe('NotificationsService', () => {
  const repo = {
    upsert: jest.fn(),
    findAll: jest.fn(),
    findById: jest.fn(),
    markRead: jest.fn(),
    markAllRead: jest.fn(),
    countUnread: jest.fn(),
    deleteNotIn: jest.fn(),
  };
  const service = new NotificationsService(repo as any);

  beforeEach(() => jest.resetAllMocks());

  it('lists with the tenant scope and reports the global unread count', async () => {
    repo.findAll.mockResolvedValue({
      items: [notification('d-1'), notification('d-2', ['u-1'])],
      total: 7,
    });
    repo.countUnread.mockResolvedValue(3);

    const result = await service.list('t-1', 'u-1', { category: 'APPROVAL', limit: 20, offset: 0 });

    expect(repo.findAll).toHaveBeenCalledWith('t-1', {
      category: 'APPROVAL',
      limit: 20,
      offset: 0,
    });
    expect(repo.countUnread).toHaveBeenCalledWith('t-1', 'u-1');
    expect(result.total).toBe(7);
    expect(result.unread).toBe(3);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ id: 'd-1', read: false });
    expect(result.items[1]).toMatchObject({ id: 'd-2', read: true });
  });

  it('marks one notification as read only inside the tenant', async () => {
    repo.markRead.mockResolvedValue(notification('d-1', ['u-1']));

    const result = await service.markRead('t-1', 'd-1', 'u-1');

    expect(repo.markRead).toHaveBeenCalledWith('t-1', 'd-1', 'u-1');
    expect(result.id).toBe('d-1');
  });

  it('rejects marking a notification from another tenant', async () => {
    repo.markRead.mockResolvedValue(null);
    await expect(service.markRead('t-2', 'd-1', 'u-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('marks all as read and removes stale alerts', async () => {
    repo.markAllRead.mockResolvedValue(4);
    repo.deleteNotIn.mockResolvedValue(2);

    await expect(service.markAllRead('t-1', 'u-1')).resolves.toEqual({ updated: 4 });
    await expect(service.removeStale('t-1', ['approval:d-1'], ['approval:'])).resolves.toEqual({
      removed: 2,
    });
    expect(repo.deleteNotIn).toHaveBeenCalledWith('t-1', ['approval:d-1'], ['approval:']);
  });

  it('records an alert through the repository', async () => {
    const input = {
      tenantId: 't-1',
      category: 'STOCK' as const,
      type: 'stock.low',
      titleKey: 'stock.low',
      params: { product: 'PVC' },
      dedupeKey: 'stock:p-1:w-1',
      severity: 'WARNING' as const,
    };
    repo.upsert.mockResolvedValue(notification('d-1'));

    await service.record(input);

    expect(repo.upsert).toHaveBeenCalledWith(input);
  });
});
