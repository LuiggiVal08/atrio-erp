import { Module } from '@nestjs/common';

import { CommercialMapService } from '../application/commercial-map.service';
import { CommercialMapController } from './commercial-map.controller';
import { GeoOverviewController } from './geo-overview.controller';

@Module({
  controllers: [CommercialMapController, GeoOverviewController],
  providers: [CommercialMapService],
  exports: [CommercialMapService],
})
export class AnalyticsModule {}
