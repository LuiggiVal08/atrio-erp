import { Module } from '@nestjs/common';

import { PartnerMigrationService } from '../application/partner-migration.service';
import { PartnerService } from '../application/partner.service';
import { PARTNER_REPOSITORY } from '../domain/partner.repository.interface';
import { PartnerController } from './partner.controller';
import { PrismaPartnerRepository } from './prisma-partner.repository';

@Module({
  controllers: [PartnerController],
  providers: [
    { provide: PARTNER_REPOSITORY, useClass: PrismaPartnerRepository },
    PartnerMigrationService,
    PartnerService,
  ],
  exports: [PARTNER_REPOSITORY, PartnerMigrationService, PartnerService],
})
export class BusinessPartnersModule {}
