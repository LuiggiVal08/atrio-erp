import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';

import { PriceListService } from '../application/price-list.service';
import {
  CreatePriceListDto,
  UpdatePriceListDto,
  AddPriceListItemDto,
  UpdatePriceListItemDto,
} from './dto/price-list.dto';

@ApiTags('Price Lists')
@Controller('purchasing/price-lists')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('purchasing')
export class PriceListController {
  constructor(private readonly priceListService: PriceListService) {}

  @Post()
  @RequirePermission('purchasing:price-list:create')
  @ApiOperation({ summary: 'Create a supplier price list' })
  async create(@Body() dto: CreatePriceListDto, @CurrentUser() user: any) {
    return this.priceListService.create(user.effectiveTenantId, dto, user.id);
  }

  @Get()
  @RequirePermission('purchasing:price-list:read')
  @ApiOperation({ summary: 'List supplier price lists' })
  async findAll(
    @CurrentUser() user: any,
    @Query('vendorId') vendorId?: string,
    @Query('activeOnly') activeOnly?: string,
    @Query('date') date?: string,
    @Query('withItems') withItems?: string,
  ) {
    return this.priceListService.findAll(user.effectiveTenantId, {
      vendorId,
      activeOnly: activeOnly === 'true',
      date,
      withItems: withItems === 'true',
    });
  }

  @Get('active')
  @RequirePermission('purchasing:price-list:read')
  @ApiOperation({ summary: 'Get the active price list for a supplier' })
  async findActive(
    @CurrentUser() user: any,
    @Query('vendorId') vendorId?: string,
    @Query('currency') currency?: string,
    @Query('date') date?: string,
  ) {
    if (!vendorId) throw new BadRequestException('vendorId is required');
    return this.priceListService.findActive(user.effectiveTenantId, vendorId, currency, date);
  }

  @Get('resolve')
  @RequirePermission('purchasing:price-list:read')
  @ApiOperation({ summary: 'Resolve supplier prices for a set of products' })
  async resolvePrices(
    @CurrentUser() user: any,
    @Query('vendorId') vendorId?: string,
    @Query('productIds') productIds?: string,
    @Query('currency') currency?: string,
    @Query('date') date?: string,
  ) {
    if (!vendorId) throw new BadRequestException('vendorId is required');
    const ids = (productIds ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    return this.priceListService.resolvePrices(
      user.effectiveTenantId,
      vendorId,
      ids,
      currency,
      date,
    );
  }

  @Get(':id/revisions')
  @RequirePermission('purchasing:price-list:read')
  @ApiOperation({ summary: 'List immutable revisions of a price list' })
  async findRevisions(@Param('id') id: string, @CurrentUser() user: any) {
    return this.priceListService.findRevisions(user.effectiveTenantId, id);
  }

  @Get(':id')
  @RequirePermission('purchasing:price-list:read')
  @ApiOperation({ summary: 'Get price list by ID' })
  async findById(@Param('id') id: string, @CurrentUser() user: any) {
    return this.priceListService.findById(user.effectiveTenantId, id);
  }

  @Patch(':id')
  @RequirePermission('purchasing:price-list:update')
  @ApiOperation({ summary: 'Append a new price list revision' })
  async update(@Param('id') id: string, @Body() dto: UpdatePriceListDto, @CurrentUser() user: any) {
    return this.priceListService.update(user.effectiveTenantId, id, dto, user.id);
  }

  @Delete(':id')
  @RequirePermission('purchasing:price-list:delete')
  @ApiOperation({ summary: 'Deactivate a price list by appending an inactive revision' })
  async delete(@Param('id') id: string, @CurrentUser() user: any) {
    return this.priceListService.delete(user.effectiveTenantId, id, user.id);
  }

  @Post(':id/items')
  @RequirePermission('purchasing:price-list:update')
  @ApiOperation({ summary: 'Add item by appending a new price list revision' })
  async addItem(
    @Param('id') id: string,
    @Body() dto: AddPriceListItemDto,
    @CurrentUser() user: any,
  ) {
    return this.priceListService.addItem(user.effectiveTenantId, id, dto, user.id);
  }

  @Patch(':id/items/:itemId')
  @RequirePermission('purchasing:price-list:update')
  @ApiOperation({ summary: 'Update an item by appending a new price list revision' })
  async updateItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdatePriceListItemDto,
    @CurrentUser() user: any,
  ) {
    return this.priceListService.updateItem(user.effectiveTenantId, id, itemId, dto, user.id);
  }

  @Delete(':id/items/:itemId')
  @RequirePermission('purchasing:price-list:update')
  @ApiOperation({ summary: 'Remove an item by appending a new price list revision' })
  async removeItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @CurrentUser() user: any,
  ) {
    return this.priceListService.removeItem(user.effectiveTenantId, id, itemId, user.id);
  }

  @Get(':id/items')
  @RequirePermission('purchasing:price-list:read')
  @ApiOperation({ summary: 'List items in the current price list revision' })
  async findItems(@Param('id') id: string, @CurrentUser() user: any) {
    return this.priceListService.findItems(user.effectiveTenantId, id);
  }
}
