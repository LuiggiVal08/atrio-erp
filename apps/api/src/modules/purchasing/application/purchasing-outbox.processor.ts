import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import type { Job } from 'bullmq';

import { PrismaService } from '@/infrastructure/database/prisma.service';

const MAX_ATTEMPTS = 5;

@Processor('purchasing-outbox')
@Injectable()
export class PurchasingOutboxProcessor extends WorkerHost {
  private readonly logger = new Logger(PurchasingOutboxProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {
    super();
  }

  async process(job: Job<{ limit?: number }>): Promise<void> {
    await this.processPending(job.data?.limit ?? 50);
  }

  async processPending(
    limit = 50,
  ): Promise<{ processed: number; retried: number; failed: number }> {
    const now = new Date();
    const claimed = await this.prisma.$transaction(async (tx) => {
      await tx.outboxEvent.updateMany({
        where: { status: 'processing', availableAt: { lt: new Date(now.getTime() - 60_000) } },
        data: { status: 'pending', availableAt: now },
      });
      const rows = await tx.outboxEvent.findMany({
        where: { status: 'pending', availableAt: { lte: now } },
        orderBy: { availableAt: 'asc' },
        take: limit,
      });
      if (!rows.length) return [];
      await tx.outboxEvent.updateMany({
        where: { id: { in: rows.map((row) => row.id) }, status: 'pending' },
        data: { status: 'processing', attempts: { increment: 1 } },
      });
      return tx.outboxEvent.findMany({
        where: { id: { in: rows.map((row) => row.id) }, status: 'processing' },
      });
    });

    let processed = 0;
    let retried = 0;
    let failed = 0;
    for (const event of claimed) {
      const payload = (event.payload as Prisma.JsonObject)?.event ?? event.payload;
      try {
        await this.eventEmitter.emitAsync(event.eventType, payload);
        await this.prisma.outboxEvent.update({
          where: { id: event.id },
          data: { status: 'processed', processedAt: new Date(), lastError: null },
        });
        processed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const attempts = event.attempts + 1;
        const exhausted = attempts >= MAX_ATTEMPTS;
        await this.prisma.outboxEvent.update({
          where: { id: event.id },
          data: {
            status: exhausted ? 'failed' : 'pending',
            availableAt: exhausted
              ? event.availableAt
              : new Date(now.getTime() + 2 ** attempts * 1000),
            lastError: message,
          },
        });
        if (exhausted) failed += 1;
        else retried += 1;
        this.logger.warn(
          `Outbox event ${event.id} publish failed (attempt ${attempts}): ${message}`,
        );
      }
    }
    return { processed, retried, failed };
  }
}
