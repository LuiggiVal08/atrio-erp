import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';

@Injectable()
export class ExchangeRateMonitorScheduler implements OnModuleInit {
  private readonly logger = new Logger(ExchangeRateMonitorScheduler.name);

  constructor(@InjectQueue('exchange-rate-monitor') private readonly queue: Queue) {}

  async onModuleInit(): Promise<void> {
    await this.queue.add(
      'check-daily-rates',
      {},
      {
        repeat: { pattern: '0 8 * * *', tz: 'UTC' },
        jobId: 'exchange-rate-monitor:daily',
      },
    );
    this.logger.log('Registered daily exchange-rate check at 08:00 UTC');
  }
}
