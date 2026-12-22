import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';

@Global()
@Module({
  imports: [
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
      },
    }),
    BullModule.registerQueue(
      { name: 'report-export' },
      { name: 'report-cleanup' },
      { name: 'report-schedule' },
      { name: 'invoice-scan' },
    ),
  ],
  exports: [BullModule],
})
export class BullQueueModule {}
