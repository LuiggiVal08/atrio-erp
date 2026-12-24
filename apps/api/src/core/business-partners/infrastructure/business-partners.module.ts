import { Module } from '@nestjs/common';

import { GeoModule } from '@/modules/geo/geo.module';

import { PartnerMigrationService } from '../application/partner-migration.service';
import { PartnerService } from '../application/partner.service';
import { PARTNER_REPOSITORY } from '../domain/partner.repository.interface';
import { PartnerController } from './partner.controller';
import { PrismaPartnerRepository } from './prisma-partner.repository';

@Module({
  imports: [GeoModule],
  controllers: [PartnerController],
  providers: [
    { provide: PARTNER_REPOSITORY, useClass: PrismaPartnerRepository },
    PartnerMigrationService,
    PartnerService,
  ],
  exports: [PARTNER_REPOSITORY, PartnerMigrationService, PartnerService],
})
export class BusinessPartnersModule {}
