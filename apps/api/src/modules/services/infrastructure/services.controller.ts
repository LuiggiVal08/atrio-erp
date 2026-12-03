import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';
import { PaymentLineService } from '@/modules/cash-payments/application/payment-line.service';
import { PaymentRateService } from '@/modules/cash-payments/application/payment-rate.service';
import { ServiceCatalogService } from '../application/service-catalog.service';
import { ServicePaymentService } from '../application/service-payment.service';
import {
  CreateServiceBillDto,
  CreateServiceDto,
  PayServiceBillDto,
  QuickServicePaymentDto,
  UpdateServiceDto,
} from './dto/services.dto';

@ApiTags('Services')
@Controller('services')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('services')
export class ServicesController {
  constructor(
    private readonly catalog: ServiceCatalogService,
    private readonly payments: ServicePaymentService,
    private readonly paymentLines: PaymentLineService,
    private readonly rates: PaymentRateService,
  ) {}

  @Post()
  @RequirePermission('services:service:create')
  @ApiOperation({ summary: 'Create a service in the catalog' })
  createService(@Body() dto: CreateServiceDto, @CurrentUser() user: any) {
    return this.catalog.create(user.effectiveTenantId, dto);
  }

  @Get()
  @RequirePermission('services:service:read')
  @ApiOperation({ summary: 'List services' })
  listServices(@CurrentUser() user: any, @Query('branchId') branchId?: string) {
    return this.catalog.findAll(user.effectiveTenantId, branchId);
  }

  @Get('bills')
  @RequirePermission('services:bill:read')
  @ApiOperation({ summary: 'List service bills' })
  listBills(
    @CurrentUser() user: any,
    @Query('status') status?: 'PENDING' | 'PAID' | 'OVERDUE',
    @Query('branchId') branchId?: string,
    @Query('serviceId') serviceId?: string,
  ) {
    return this.catalog.listBills(user.effectiveTenantId, { status, branchId, serviceId });
  }

  @Post('bills')
  @RequirePermission('services:bill:create')
  @ApiOperation({ summary: 'Register a service bill' })
  createBill(@Body() dto: CreateServiceBillDto, @CurrentUser() user: any) {
    return this.catalog.createBill(user.effectiveTenantId, {
      ...dto,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
      createdById: user.id,
      updatedById: user.id,
    });
  }

  @Get('bills/:id')
  @RequirePermission('services:bill:read')
  @ApiOperation({ summary: 'Get a service bill' })
  getBill(@Param('id') id: string, @CurrentUser() user: any) {
    return this.catalog.findBill(id, user.effectiveTenantId);
  }

  @Get('bills/:id/payments')
  @RequirePermission('services:bill:read')
  @ApiOperation({ summary: 'List payment lines of a service bill' })
  listBillPayments(@Param('id') id: string, @CurrentUser() user: any) {
    return this.paymentLines.listForDocument(user.effectiveTenantId, 'service_bill', id);
  }

  @Post('bills/:id/pay')
  @RequirePermission('services:bill:pay')
  @ApiOperation({ summary: 'Pay a service bill (total, partial or mixed) and register the payment line' })
  payBill(@Param('id') id: string, @Body() dto: PayServiceBillDto, @CurrentUser() user: any) {
    return this.payments.pay({
      ...dto,
      tenantId: user.effectiveTenantId,
      userId: user.id,
      billId: id,
    });
  }

  @Post('quick-pay')
  @RequirePermission('services:bill:pay')
  @ApiOperation({ summary: 'Register a service and pay it immediately' })
  async quickPay(@Body() dto: QuickServicePaymentDto, @CurrentUser() user: any) {
    const tenantId = user.effectiveTenantId;
    let serviceId = dto.serviceId;
    if (!serviceId) {
      if (!dto.name?.trim()) throw new BadRequestException('Service name is required');
      const service = await this.catalog.create(tenantId, {
        name: dto.name,
        branchId: dto.branchId,
        partnerId: dto.partnerId,
        currency: dto.currency,
        periodicity: dto.periodicity,
        defaultAmount: dto.defaultAmount ?? dto.amount,
      });
      serviceId = service.id;
    }
    const bill = await this.catalog.createBill(tenantId, {
      serviceId,
      period: dto.period,
      amount: dto.amount,
      currency: dto.currency,
      branchId: dto.branchId,
      partnerId: dto.partnerId,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
      notes: dto.notes,
      createdById: user.id,
      updatedById: user.id,
    });
    const probe = await this.rates.resolve({
      tenantId,
      amount: dto.amount,
      currency: dto.currency,
      documentCurrency: dto.currency,
      branchId: dto.branchId,
    });
    const paymentAmount = probe.igtfRate > 0
      ? Math.round((dto.amount / (1 - probe.igtfRate) + Number.EPSILON) * 100) / 100
      : dto.amount;
    return this.payments.pay({
      ...dto,
      tenantId,
      userId: user.id,
      billId: bill.id,
      amount: paymentAmount,
    });
  }

  @Get(':id')
  @RequirePermission('services:service:read')
  @ApiOperation({ summary: 'Get a service' })
  getService(@Param('id') id: string, @CurrentUser() user: any) {
    return this.catalog.findById(id, user.effectiveTenantId);
  }

  @Patch(':id')
  @RequirePermission('services:service:update')
  @ApiOperation({ summary: 'Update a service' })
  updateService(@Param('id') id: string, @Body() dto: UpdateServiceDto, @CurrentUser() user: any) {
    return this.catalog.update(id, user.effectiveTenantId, dto);
  }

  @Delete(':id')
  @RequirePermission('services:service:delete')
  @ApiOperation({ summary: 'Soft-delete a service' })
  deleteService(@Param('id') id: string, @CurrentUser() user: any) {
    return this.catalog.softDelete(id, user.effectiveTenantId);
  }
}
