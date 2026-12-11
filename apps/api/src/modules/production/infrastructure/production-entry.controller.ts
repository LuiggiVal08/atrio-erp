import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';

import { ProductionEntryService } from '../application/production-entry.service';
import { CreateProductionEntryDto } from './dto/create-production-entry.dto';

@ApiTags('Production')
@Controller('inventory/production-entries')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('inventory')
export class ProductionEntryController {
  constructor(private readonly service: ProductionEntryService) {}

  private tenantId(user: any): string {
    if (!user?.effectiveTenantId) throw new Error('Tenant context is required');
    return user.effectiveTenantId;
  }

  @Post()
  @RequirePermission('inventory:product:create')
  @ApiOperation({ summary: 'Create a production entry' })
  create(@Body() dto: CreateProductionEntryDto, @CurrentUser() user: any) {
    return this.service.create({ ...dto, tenantId: this.tenantId(user) });
  }

  @Get()
  @RequirePermission('inventory:product:read')
  @ApiOperation({ summary: 'List production entries' })
  findAll(@CurrentUser() user: any) {
    return this.service.findAll(this.tenantId(user));
  }

  @Get(':id')
  @RequirePermission('inventory:product:read')
  @ApiOperation({ summary: 'Get a production entry' })
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.findById(this.tenantId(user), id);
  }

  @Post(':id/post')
  @RequirePermission('inventory:stock:adjust')
  @ApiOperation({ summary: 'Post a production entry and apply stock movements' })
  post(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.post(this.tenantId(user), id, user?.id);
  }

  @Post(':id/cancel')
  @RequirePermission('inventory:stock:adjust')
  @ApiOperation({ summary: 'Cancel a draft production entry' })
  cancel(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.cancel(this.tenantId(user), id);
  }
}
