import { Module } from '@nestjs/common';
import { ProductionEntryService } from './application/production-entry.service';
import { ProductionEntryController } from './infrastructure/production-entry.controller';
import { PrismaProductionRepository } from './infrastructure/prisma-production.repository';
import { PRODUCTION_REPOSITORY } from './domain/production.repository.interface';
import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';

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
