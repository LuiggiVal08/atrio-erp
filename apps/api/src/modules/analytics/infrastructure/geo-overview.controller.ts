import { Controller, Get, UseGuards, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';
import { TenantAccessGuard } from '@/common/guards/tenant-access.guard';

import { CommercialMapService } from '../application/commercial-map.service';
import { CommercialMapQueryDto } from './dto/commercial-map.dto';

@ApiTags('Analytics')
@Controller('geo-overview')
@UseGuards(JwtAuthGuard, TenantAccessGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('commercial-map')
export class GeoOverviewController {
  constructor(private readonly commercialMapService: CommercialMapService) {}

  @Get()
  @RequirePermission('commercial-map:view')
  @ApiOperation({
    summary: 'Geo overview data (branches, vendors, clients, heatmap)',
  })
  getGeoOverview(@CurrentUser() user: any, @Query() query: CommercialMapQueryDto) {
    return this.commercialMapService.getCommercialMap(user.effectiveTenantId, query);
  }
}
