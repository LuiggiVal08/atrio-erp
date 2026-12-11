import { Module } from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';

import { ProductionEntryService } from './application/production-entry.service';
import { PRODUCTION_REPOSITORY } from './domain/production.repository.interface';
import { PrismaProductionRepository } from './infrastructure/prisma-production.repository';
import { ProductionEntryController } from './infrastructure/production-entry.controller';

@Module({
  controllers: [ProductionEntryController],
  providers: [
    ProductionEntryService,
    OperationIdempotencyService,
    { provide: PRODUCTION_REPOSITORY, useClass: PrismaProductionRepository },
  ],
  exports: [ProductionEntryService, PRODUCTION_REPOSITORY],
})
export class ProductionModule {}
