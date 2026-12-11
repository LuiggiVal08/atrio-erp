import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';

import { ProductSupplierService } from '../application/product-supplier.service';
import { CreateProductSupplierDto, UpdateProductSupplierDto } from './dto/product-supplier.dto';

@ApiTags('Inventory')
@Controller('inventory/products/:productId/suppliers')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('inventory')
export class ProductSupplierController {
  constructor(private readonly service: ProductSupplierService) {}

  private tenantId(user: any): string {
    if (!user?.effectiveTenantId) throw new BadRequestException('Tenant context is required');
    return user.effectiveTenantId;
  }

  @Get()
  @RequirePermission('inventory:product:read')
  @ApiOperation({ summary: 'List suppliers of a product' })
  async list(@Param('productId') productId: string, @CurrentUser() user: any) {
    return this.service.findAll(this.tenantId(user), productId);
  }

  @Post()
  @RequirePermission('inventory:product:update')
  @ApiOperation({ summary: 'Associate a supplier to a product' })
  async create(
    @Param('productId') productId: string,
    @Body() dto: CreateProductSupplierDto,
    @CurrentUser() user: any,
  ) {
    return this.service.create(this.tenantId(user), productId, dto);
  }

  @Patch(':supplierId')
  @RequirePermission('inventory:product:update')
  @ApiOperation({ summary: 'Update product-supplier commercial terms' })
  async update(
    @Param('productId') productId: string,
    @Param('supplierId') supplierId: string,
    @Body() dto: UpdateProductSupplierDto,
    @CurrentUser() user: any,
  ) {
    return this.service.update(this.tenantId(user), productId, supplierId, dto);
  }

  @Patch(':supplierId/primary')
  @RequirePermission('inventory:product:update')
  @ApiOperation({ summary: 'Set the primary supplier of a product' })
  async setPrimary(
    @Param('productId') productId: string,
    @Param('supplierId') supplierId: string,
    @CurrentUser() user: any,
  ) {
    await this.service.setPrimary(this.tenantId(user), productId, supplierId);
    return this.service.findAll(this.tenantId(user), productId);
  }

  @Delete(':supplierId')
  @RequirePermission('inventory:product:update')
  @ApiOperation({ summary: 'Remove a supplier from a product' })
  async remove(
    @Param('productId') productId: string,
    @Param('supplierId') supplierId: string,
    @CurrentUser() user: any,
  ) {
    await this.service.remove(this.tenantId(user), productId, supplierId);
    return this.service.findAll(this.tenantId(user), productId);
  }
}
