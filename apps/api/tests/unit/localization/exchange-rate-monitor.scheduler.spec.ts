import { Queue } from 'bullmq';

import { ExchangeRateMonitorScheduler } from '../../../src/modules/localization/application/exchange-rate-monitor.scheduler';

describe('ExchangeRateMonitorScheduler', () => {
  it('registers a single daily UTC repeatable job', async () => {
    const queue = { add: jest.fn().mockResolvedValue(undefined) };
    const scheduler = new ExchangeRateMonitorScheduler(queue as unknown as Queue);

    await scheduler.onModuleInit();

    expect(queue.add).toHaveBeenCalledWith(
      'check-daily-rates',
      {},
      {
        repeat: { pattern: '0 8 * * *', tz: 'UTC' },
        jobId: 'exchange-rate-monitor:daily',
      },
    );
  });
});
