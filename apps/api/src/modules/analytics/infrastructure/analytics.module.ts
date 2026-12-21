import { Module } from '@nestjs/common';

import { CommercialMapService } from '../application/commercial-map.service';
import { CommercialMapController } from './commercial-map.controller';

@Module({
  controllers: [CommercialMapController],
  providers: [CommercialMapService],
  exports: [CommercialMapService],
})
export class AnalyticsModule {}
