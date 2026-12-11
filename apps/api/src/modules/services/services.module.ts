import { Module } from '@nestjs/common';

import { AuditModule } from '@/common/audit/audit.module';
import { CashPaymentsModule } from '@/modules/cash-payments/cash-payments.module';
import { LocalizationModule } from '@/modules/localization/localization.module';

import { ServiceCatalogService } from './application/service-catalog.service';
import { ServicePaymentService } from './application/service-payment.service';
import { SERVICES_REPOSITORY } from './domain/services.repository.interface';
import { PrismaServicesRepository } from './infrastructure/prisma-services.repository';
import { ServicesController } from './infrastructure/services.controller';

@Module({
  imports: [LocalizationModule, CashPaymentsModule, AuditModule],
  controllers: [ServicesController],
  providers: [
    ServiceCatalogService,
    ServicePaymentService,
    PrismaServicesRepository,
    { provide: SERVICES_REPOSITORY, useExisting: PrismaServicesRepository },
  ],
})
export class ServicesModule {}
