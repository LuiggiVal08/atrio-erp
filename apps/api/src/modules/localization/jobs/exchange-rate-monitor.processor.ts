import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Job } from 'bullmq';

import { ExchangeRateMonitorService } from '../application/exchange-rate-monitor.service';

@Processor('exchange-rate-monitor')
@Injectable()
export class ExchangeRateMonitorProcessor extends WorkerHost {
  constructor(private readonly monitor: ExchangeRateMonitorService) {
    super();
  }

  async process(_job: Job): Promise<void> {
    await this.monitor.checkAllTenants();
  }
}
