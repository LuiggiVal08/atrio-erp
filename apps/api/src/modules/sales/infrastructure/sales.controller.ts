import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';

import { JwtAuthGuard } from '@/common/auth/jwt-auth.guard';
import { RbacGuard } from '@/common/auth/rbac.guard';
import { RequirePermission } from '@/common/auth/require-permission.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ModuleEnabledGuard } from '@/common/guards/module-enabled.guard';
import { RequireModule } from '@/common/guards/require-module.decorator';

import { CommissionService } from '../application/commission.service';
import { SalesInvoiceService } from '../application/sales-invoice.service';
import { SalesOrderService } from '../application/sales-order.service';
import { SalesReturnService } from '../application/sales-return.service';
import { PayCommissionDto } from './dto/commission.dto';
import { CreateSalesReturnDto, UpdateSalesReturnStatusDto } from './dto/sales-return.dto';
import {
  CreateSalesOrderDto,
  AddSalesOrderLineDto,
  UpdateSalesOrderDto,
  UpdateSalesOrderStatusDto,
  CreateSalesInvoiceDto,
  UpdateSalesInvoiceDto,
  PayInvoiceDto,
} from './dto/sales.dto';

@ApiTags('Sales')
@Controller('sales')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('sales')
export class SalesController {
  constructor(
    private readonly orderService: SalesOrderService,
    private readonly invoiceService: SalesInvoiceService,
    private readonly commissionService: CommissionService,
    private readonly returnService: SalesReturnService,
  ) {}

  // ---- ORDERS ----

  @Post('orders')
  @RequirePermission('sales:order:create')
  @ApiOperation({ summary: 'Create sales order' })
  async createOrder(@Body() dto: CreateSalesOrderDto, @CurrentUser() user: any) {
    return this.orderService.create({ tenantId: user.effectiveTenantId, ...dto });
  }

  @Get('orders')
  @RequirePermission('sales:order:read')
  @ApiOperation({ summary: 'List sales orders' })
  async listOrders(@CurrentUser() user: any) {
    return this.orderService.findAll(user.effectiveTenantId);
  }

  @Get('orders/:id')
  @RequirePermission('sales:order:read')
  @ApiOperation({ summary: 'Get sales order by ID' })
  async getOrder(@Param('id') id: string) {
    return this.orderService.findById(id);
  }

  @Post('orders/:id/lines')
  @RequirePermission('sales:order:update')
  @ApiOperation({ summary: 'Add a sales order line with margin validation' })
  async addOrderLine(@Param('id') id: string, @Body() dto: AddSalesOrderLineDto) {
    return this.orderService.addLine(id, dto);
  }

  @Patch('orders/:id')
  @RequirePermission('sales:order:update')
  @ApiOperation({ summary: 'Update sales order' })
  async updateOrder(@Param('id') id: string, @Body() dto: UpdateSalesOrderDto) {
    return this.orderService.update(id, dto);
  }

  @Delete('orders/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('sales:order:delete')
  @ApiOperation({ summary: 'Delete sales order' })
  async deleteOrder(@Param('id') id: string, @CurrentUser() user: any) {
    await this.orderService.delete(id, user.effectiveTenantId);
  }

  @Patch('orders/:id/status')
  @RequirePermission('sales:order:update')
  @ApiOperation({ summary: 'Update order status' })
  async updateOrderStatus(@Param('id') id: string, @Body() dto: UpdateSalesOrderStatusDto) {
    return this.orderService.updateStatus(id, dto.status);
  }

  // ---- INVOICES ----

  @Post('invoices')
  @RequirePermission('sales:invoice:create')
  @ApiOperation({ summary: 'Create sales invoice' })
  async createInvoice(@Body() dto: CreateSalesInvoiceDto, @CurrentUser() user: any) {
    return this.invoiceService.create({
      tenantId: user.effectiveTenantId,
      ...dto,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
    });
  }

  @Get('invoices')
  @RequirePermission('sales:invoice:read')
  @ApiOperation({ summary: 'List sales invoices' })
  async listInvoices(@CurrentUser() user: any) {
    return this.invoiceService.findAll(user.effectiveTenantId);
  }

  @Get('invoices/:id')
  @RequirePermission('sales:invoice:read')
  @ApiOperation({ summary: 'Get sales invoice by ID' })
  async getInvoice(@Param('id') id: string) {
    return this.invoiceService.findById(id);
  }

  @Patch('invoices/:id')
  @RequirePermission('sales:invoice:update')
  @ApiOperation({ summary: 'Update sales invoice' })
  async updateInvoice(@Param('id') id: string, @Body() dto: UpdateSalesInvoiceDto) {
    return this.invoiceService.update(id, dto);
  }

  @Delete('invoices/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('sales:invoice:delete')
  @ApiOperation({ summary: 'Delete sales invoice' })
  async deleteInvoice(@Param('id') id: string, @CurrentUser() user: any) {
    await this.invoiceService.delete(id, user.effectiveTenantId);
  }

  @Patch('invoices/:id/approve')
  @RequirePermission('sales:invoice:approve')
  @ApiOperation({ summary: 'Approve sales invoice (deducts stock)' })
  async approveInvoice(@Param('id') id: string) {
    return this.invoiceService.approve(id);
  }

  @Patch('invoices/:id/pay')
  @RequirePermission('sales:invoice:pay')
  @ApiOperation({ summary: 'Register payment for invoice' })
  async payInvoice(@Param('id') id: string, @Body() dto: PayInvoiceDto, @CurrentUser() user: any) {
    return this.invoiceService.pay(id, dto.paymentMethodId, {
      cashSessionId: dto.cashSessionId,
      cashRegisterId: dto.cashRegisterId,
      userId: user.id,
    });
  }

  // ---- COMMISSIONS ----

  @Get('commissions')
  @RequirePermission('sales:commission:read')
  @ApiOperation({ summary: 'List all commissions' })
  async listCommissions(@CurrentUser() user: any) {
    return this.commissionService.findAll(user.effectiveTenantId);
  }

  @Get('commissions/summary')
  @RequirePermission('sales:commission:read')
  @ApiOperation({ summary: 'Get commission summary counts' })
  async getCommissionSummary(@CurrentUser() user: any) {
    return this.commissionService.getSummary(user.effectiveTenantId);
  }

  @Get('commissions/:id')
  @RequirePermission('sales:commission:read')
  @ApiOperation({ summary: 'Get commission by ID' })
  async getCommission(@Param('id') id: string) {
    return this.commissionService.findById(id);
  }

  @Get('commissions/salesperson/:salespersonId')
  @RequirePermission('sales:commission:read')
  @ApiOperation({ summary: 'List commissions by salesperson' })
  async listCommissionsBySalesperson(
    @CurrentUser() user: any,
    @Param('salespersonId') salespersonId: string,
  ) {
    return this.commissionService.findBySalesperson(user.effectiveTenantId, salespersonId);
  }

  @Patch('commissions/:id/pay')
  @RequirePermission('sales:commission:pay')
  @ApiOperation({ summary: 'Mark commission as paid' })
  async payCommission(@Param('id') id: string, @Body() dto: PayCommissionDto) {
    return this.commissionService.pay(id, dto.notes);
  }

  @Patch('commissions/:id/cancel')
  @RequirePermission('sales:commission:pay')
  @ApiOperation({ summary: 'Cancel commission' })
  async cancelCommission(@Param('id') id: string) {
    return this.commissionService.cancel(id);
  }

  // ---- RETURNS ----

  @Post('returns')
  @RequirePermission('sales:return:create')
  @ApiOperation({ summary: 'Create sales return' })
  async createReturn(@Body() dto: CreateSalesReturnDto, @CurrentUser() user: any) {
    return this.returnService.create({
      tenantId: user.effectiveTenantId,
      userId: user.id,
      ...dto,
    });
  }

  @Get('returns')
  @RequirePermission('sales:return:read')
  @ApiOperation({ summary: 'List sales returns' })
  async listReturns(@CurrentUser() user: any) {
    return this.returnService.findAll(user.effectiveTenantId);
  }

  @Get('returns/:id')
  @RequirePermission('sales:return:read')
  @ApiOperation({ summary: 'Get sales return by ID' })
  async getReturn(@Param('id') id: string, @CurrentUser() user: any) {
    return this.returnService.findById(id, user.effectiveTenantId);
  }

  @Patch('returns/:id/status')
  @RequirePermission('sales:return:update')
  @ApiOperation({ summary: 'Update return status' })
  async updateReturnStatus(
    @Param('id') id: string,
    @Body() dto: UpdateSalesReturnStatusDto,
    @CurrentUser() user: any,
  ) {
    return this.returnService.updateStatus(id, dto.status, user.effectiveTenantId);
  }

  @Delete('returns/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('sales:return:delete')
  @ApiOperation({ summary: 'Delete sales return' })
  async deleteReturn(@Param('id') id: string, @CurrentUser() user: any) {
    await this.returnService.delete(id, user.effectiveTenantId);
  }
}
