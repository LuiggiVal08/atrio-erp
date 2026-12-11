import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';

import { GeoService } from '../application/geo.service';

@ApiTags('Geo')
@Controller('geo')
@UseGuards(JwtAuthGuard)
export class GeoController {
  constructor(private readonly geoService: GeoService) {}

  @Get('countries')
  @ApiOperation({ summary: 'List supported countries' })
  listCountries() {
    return this.geoService.listCountries();
  }

  @Get('countries/:countryIso2/states')
  @ApiOperation({ summary: 'List states for a country' })
  listStates(@Param('countryIso2') countryIso2: string) {
    return this.geoService.listStates(countryIso2);
  }

  @Get('states/:stateId/cities')
  @ApiOperation({ summary: 'List cities for a state' })
  listCities(@Param('stateId') stateId: string) {
    return this.geoService.listCities(stateId);
  }
}
