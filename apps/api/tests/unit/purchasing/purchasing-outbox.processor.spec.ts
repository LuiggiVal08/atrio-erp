import { PurchasingOutboxProcessor } from '../../../src/modules/purchasing/application/purchasing-outbox.processor';

function harness() {
  const events = new Map<string, any>([
    [
      'outbox-1',
      {
        id: 'outbox-1',
        eventType: 'document.received',
        attempts: 0,
        status: 'pending',
        availableAt: new Date('2026-01-01T00:00:00.000Z'),
        payload: { event: { eventType: 'document.received', documentId: 'po-1' } },
      },
    ],
  ]);
  const tx = {
    outboxEvent: {
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const event of events.values()) {
          if (where.status === 'processing' && data.status === 'pending') {
            if (event.status === 'processing') {
              event.status = 'pending';
              count += 1;
            }
            continue;
          }
          if (
            where.id?.in?.includes(event.id) &&
            event.status === 'pending' &&
            data.status === 'processing'
          ) {
            event.status = 'processing';
            event.attempts += 1;
            count += 1;
          }
        }
        return { count };
      }),
      findMany: jest.fn(async ({ where }: any) =>
        Array.from(events.values()).filter((event) => {
          if (where.status === 'processing') return event.status === 'processing';
          return event.status === 'pending' && event.availableAt <= new Date();
        }),
      ),
    },
  };
  const prisma: any = {
    $transaction: jest.fn(async (fn: any) => fn(tx)),
    outboxEvent: {
      findMany: jest.fn(async () => []),
      update: jest.fn(async ({ where, data }: any) => {
        events.set(where.id, { ...events.get(where.id), ...data });
        return events.get(where.id);
      }),
    },
  };
  const emitter = { emitAsync: jest.fn().mockResolvedValue([]) };
  return {
    processor: new PurchasingOutboxProcessor(prisma, emitter as any),
    prisma,
    emitter,
    events,
    tx,
  };
}

describe('PurchasingOutboxProcessor', () => {
  it('publishes claimed events through the event bus and marks them processed', async () => {
    const h = harness();
    const result = await h.processor.processPending();
    expect(result).toEqual({ processed: 1, retried: 0, failed: 0 });
    expect(h.emitter.emitAsync).toHaveBeenCalledWith('document.received', {
      eventType: 'document.received',
      documentId: 'po-1',
    });
    expect(h.events.get('outbox-1')).toMatchObject({
      status: 'processed',
      processedAt: expect.any(Date),
      lastError: null,
    });
  });

  it('retries failed publications with backoff instead of losing the event', async () => {
    const h = harness();
    h.emitter.emitAsync.mockRejectedValueOnce(new Error('bus down'));
    const result = await h.processor.processPending();
    expect(result).toEqual({ processed: 0, retried: 1, failed: 0 });
    expect(h.events.get('outbox-1')).toMatchObject({ status: 'pending', lastError: 'bus down' });
    expect(h.events.get('outbox-1').availableAt).toBeInstanceOf(Date);
  });
});
