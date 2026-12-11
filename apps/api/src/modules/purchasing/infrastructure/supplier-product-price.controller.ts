import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';

import { SupplierProductPriceService } from '../application/supplier-product-price.service';
import { UpsertSupplierProductPriceDto } from './dto/supplier-product-price.dto';

@ApiTags('Supplier Product Prices')
@Controller('purchasing/supplier-product-prices')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('purchasing')
export class SupplierProductPriceController {
  constructor(private readonly service: SupplierProductPriceService) {}

  @Post()
  @RequirePermission('purchasing:price-list:create')
  @ApiOperation({ summary: 'Register an optional supplier product price' })
  async upsert(@Body() dto: UpsertSupplierProductPriceDto, @CurrentUser() user: any) {
    return this.service.upsert(user.effectiveTenantId, user.id, dto);
  }

  @Get('product/:productId')
  @RequirePermission('purchasing:price-list:read')
  @ApiOperation({ summary: 'List supplier prices for a product' })
  async findByProduct(@Param('productId') productId: string, @CurrentUser() user: any) {
    return this.service.findByProduct(user.effectiveTenantId, productId);
  }

  @Get('product/:productId/suggestion')
  @RequirePermission('purchasing:price-list:read')
  @ApiOperation({ summary: 'Suggest a supplier price with precedence over product cost' })
  async suggest(
    @Param('productId') productId: string,
    @Query('supplierId') supplierId: string | undefined,
    @CurrentUser() user: any,
  ) {
    return { unitCost: await this.service.suggest(user.effectiveTenantId, productId, supplierId) };
  }
}
