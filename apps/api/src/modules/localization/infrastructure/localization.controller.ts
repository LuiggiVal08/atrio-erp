import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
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

import { BaseCurrencyChangeService } from '../application/base-currency-change.service';
import { CurrencyConfigService } from '../application/currency-config.service';
import { CurrencyRateService } from '../application/currency-rate.service';
import { ExchangeRateSyncService } from '../application/exchange-rate-sync.service';
import { LocalizationTaxService } from '../application/localization-tax.service';
import {
  CreateTaxDto,
  UpdateTaxDto,
  CreateCurrencyRateDto,
  SyncCurrencyRateDto,
  PreviewCurrencyRateDto,
  SetTenantCurrencyDto,
  SetBranchCurrencyDto,
  UpdatePricingCurrencyDto,
  PreviewBaseCurrencyChangeDto,
  ChangeBaseCurrencyDto,
} from './dto/localization.dto';

@ApiTags('Localization')
@Controller('localization')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('localization')
export class LocalizationController {
  constructor(
    private readonly taxService: LocalizationTaxService,
    private readonly rateService: CurrencyRateService,
    private readonly syncService: ExchangeRateSyncService,
    private readonly currencyConfig: CurrencyConfigService,
    private readonly baseCurrencyChange: BaseCurrencyChangeService,
  ) {}

  @Post('taxes')
  @RequirePermission('localization:tax:create')
  @ApiOperation({ summary: 'Create tax' })
  async createTax(@Body() dto: CreateTaxDto, @CurrentUser() user: any) {
    return this.taxService.create({ tenantId: user.effectiveTenantId, ...dto });
  }

  @Get('taxes')
  @RequirePermission('localization:tax:read')
  @ApiOperation({ summary: 'List taxes' })
  async listTaxes(@CurrentUser() user: any) {
    return this.taxService.findAll(user.effectiveTenantId);
  }

  @Get('taxes/:id')
  @RequirePermission('localization:tax:read')
  @ApiOperation({ summary: 'Get tax by ID' })
  async getTax(@Param('id') id: string, @CurrentUser() user: any) {
    return this.taxService.findById(id, user.effectiveTenantId);
  }

  @Patch('taxes/:id')
  @RequirePermission('localization:tax:update')
  @ApiOperation({ summary: 'Update tax' })
  async updateTax(@Param('id') id: string, @Body() dto: UpdateTaxDto, @CurrentUser() user: any) {
    return this.taxService.update(id, dto, user.effectiveTenantId);
  }

  @Delete('taxes/:id')
  @RequirePermission('localization:tax:delete')
  @ApiOperation({ summary: 'Delete tax' })
  async deleteTax(@Param('id') id: string, @CurrentUser() user: any) {
    return this.taxService.delete(id, user.effectiveTenantId);
  }

  @Post('currency-rates')
  @RequirePermission('localization:currency-rate:create')
  @ApiOperation({ summary: 'Create currency rate' })
  async createRate(@Body() dto: CreateCurrencyRateDto, @CurrentUser() user: any) {
    return this.rateService.create({
      tenantId: user.effectiveTenantId,
      fromCurrency: dto.fromCurrency,
      toCurrency: dto.toCurrency,
      rate: dto.rate,
      date: new Date(dto.date),
    });
  }

  @Post('currency-rates/preview')
  @RequirePermission('localization:currency-rate:read')
  @ApiOperation({ summary: 'Preview a currency rate from external providers without saving it' })
  async previewRate(@Body() dto: PreviewCurrencyRateDto, @CurrentUser() user: any) {
    return this.syncService.preview(
      user.effectiveTenantId,
      dto.fromCurrency,
      dto.toCurrency,
      dto.providerIds,
    );
  }

  @Post('currency-rates/sync')
  @RequirePermission('localization:currency-rate:create')
  @ApiOperation({ summary: 'Synchronize a currency rate from external providers' })
  async syncRate(@Body() dto: SyncCurrencyRateDto, @CurrentUser() user: any) {
    return this.syncService.sync(
      user.effectiveTenantId,
      dto.fromCurrency,
      dto.toCurrency,
      dto.providerIds,
    );
  }

  @Get('currency-rates')
  @RequirePermission('localization:currency-rate:read')
  @ApiOperation({ summary: 'List currency rates' })
  async listRates(
    @CurrentUser() user: any,
    @Query('from') fromCurrency?: string,
    @Query('to') toCurrency?: string,
  ) {
    return this.rateService.findAll(user.effectiveTenantId, fromCurrency, toCurrency);
  }

  @Get('currency-rates/latest')
  @RequirePermission('localization:currency-rate:read')
  @ApiOperation({ summary: 'Get latest rate for date' })
  async getRateAtDate(
    @CurrentUser() user: any,
    @Query('from') fromCurrency: string,
    @Query('to') toCurrency: string,
    @Query('date') date: string,
  ) {
    return this.rateService.getRateAtDate(
      user.effectiveTenantId,
      fromCurrency,
      toCurrency,
      new Date(date),
    );
  }

  @Get('currencies')
  @RequirePermission('localization:currency-rate:read')
  @ApiOperation({ summary: 'List tenant currency configuration' })
  async listCurrencies(@CurrentUser() user: any, @Query('branchId') branchId?: string) {
    if (branchId)
      return this.currencyConfig.listEffectiveCurrencies(user.effectiveTenantId, branchId);
    return this.currencyConfig.listTenantCurrencies(user.effectiveTenantId);
  }

  @Get('pricing-currency')
  @RequirePermission('localization:currency-rate:read')
  @ApiOperation({ summary: 'Resolve the currency used to price products' })
  async getPricingCurrency(@CurrentUser() user: any, @Query('branchId') branchId?: string) {
    return this.currencyConfig.resolveReferenceCurrency(user.effectiveTenantId, branchId);
  }

  @Put('pricing-currency')
  @RequirePermission('localization:currency-rate:update')
  @ApiOperation({ summary: 'Set the tenant or branch pricing currency' })
  async updatePricingCurrency(@Body() dto: UpdatePricingCurrencyDto, @CurrentUser() user: any) {
    return this.currencyConfig.updatePricingCurrency(user.effectiveTenantId, dto);
  }

  @Post('currencies/base/preview')
  @RequirePermission('localization:currency-rate:update')
  @ApiOperation({ summary: 'Preview a tenant base currency change' })
  async previewBaseCurrencyChange(
    @Body() dto: PreviewBaseCurrencyChangeDto,
    @CurrentUser() user: any,
  ) {
    return this.baseCurrencyChange.preview(user.effectiveTenantId, dto.target, dto.pivotCurrency);
  }

  @Put('currencies/base/:currency')
  @RequirePermission('localization:currency-rate:update')
  @ApiOperation({ summary: 'Change the tenant base currency' })
  async setBaseCurrency(
    @Param('currency') currency: string,
    @Body() dto: ChangeBaseCurrencyDto,
    @CurrentUser() user: any,
  ) {
    return this.baseCurrencyChange.change(
      user.effectiveTenantId,
      {
        expectedBase: dto.expectedBase,
        target: currency,
        confirm: dto.confirm,
        ...(dto.pivotCurrency ? { pivotCurrency: dto.pivotCurrency } : {}),
      },
      user?.id ?? null,
    );
  }

  @Put('currencies/:currency')
  @RequirePermission('localization:currency-rate:update')
  @ApiOperation({ summary: 'Enable or disable a tenant currency' })
  async setTenantCurrency(
    @Param('currency') currency: string,
    @Body() dto: SetTenantCurrencyDto,
    @CurrentUser() user: any,
  ) {
    return this.currencyConfig.setTenantCurrency(user.effectiveTenantId, currency, dto);
  }

  @Put('branches/:branchId/currencies/:currency')
  @RequirePermission('localization:currency-rate:update')
  @ApiOperation({ summary: 'Override branch currency availability' })
  async setBranchCurrency(
    @Param('branchId') branchId: string,
    @Param('currency') currency: string,
    @Body() dto: SetBranchCurrencyDto,
    @CurrentUser() user: any,
  ) {
    return this.currencyConfig.setBranchCurrency(
      user.effectiveTenantId,
      branchId,
      currency,
      dto.isEnabled,
    );
  }
}
