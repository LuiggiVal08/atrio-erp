import { NotificationEventListener } from '../../../src/modules/notifications/application/notification-event.listener';

describe('NotificationEventListener', () => {
  const alerts = { sync: jest.fn().mockResolvedValue(undefined) };
  const listener = new NotificationEventListener(alerts as any);

  beforeEach(() => jest.resetAllMocks());

  it.each([
    ['onDocumentStatusChanged', { tenantId: 't-1' }],
    ['onDocumentApproved', { tenantId: 't-1' }],
    ['onDocumentReceived', { tenantId: 't-1' }],
  ])('resynchronizes alerts after %s', async (method, payload) => {
    await (listener as any)[method](payload);
    expect(alerts.sync).toHaveBeenCalledWith('t-1');
  });

  it('ignores events without tenant context', async () => {
    await listener.onDocumentStatusChanged({ documentId: 'doc-1' });
    expect(alerts.sync).not.toHaveBeenCalled();
  });
});
