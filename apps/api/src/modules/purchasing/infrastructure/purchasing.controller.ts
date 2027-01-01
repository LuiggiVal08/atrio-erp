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

import { PurchaseInvoiceService } from '../application/purchase-invoice.service';
import { PurchaseOrderService } from '../application/purchase-order.service';
import { PurchaseReturnService } from '../application/purchase-return.service';
import { PurchasingMetricsService } from '../application/purchasing-metrics.service';
import { SupplierPaymentPolicyService } from '../application/supplier-payment-policy.service';
import {
  CreatePurchaseOrderDto,
  UpdatePurchaseOrderDto,
  UpdatePurchaseOrderStatusDto,
  CreatePurchaseReturnDto,
  UpdatePurchaseReturnStatusDto,
  ReceiveOrderDto,
  CompleteReceiveOrderDto,
  CreatePurchaseInvoiceDto,
  ApprovePurchaseInvoiceDto,
  PayPurchaseInvoiceDto,
  CreditPurchaseInvoiceDto,
  CancelPurchaseInvoiceDto,
  UpsertPartnerPaymentCurrencyDto,
} from './dto/purchasing.dto';

@ApiTags('Purchasing')
@Controller('purchasing')
@UseGuards(JwtAuthGuard, RbacGuard, ModuleEnabledGuard)
@RequireModule('purchasing')
export class PurchasingController {
  constructor(
    private readonly orderService: PurchaseOrderService,
    private readonly returnService: PurchaseReturnService,
    private readonly metricsService: PurchasingMetricsService,
    private readonly invoiceService: PurchaseInvoiceService,
    private readonly supplierPolicies: SupplierPaymentPolicyService,
  ) {}

  private invoiceActor(user: any) {
    return {
      tenantId: user.effectiveTenantId,
      userId: user.id,
      permissions: user.permissions ?? [],
    };
  }

  @Post('orders')
  @RequirePermission('purchasing:order:create')
  @ApiOperation({ summary: 'Create purchase order' })
  async createOrder(@Body() dto: CreatePurchaseOrderDto, @CurrentUser() user: any) {
    return this.orderService.create({
      tenantId: user.effectiveTenantId,
      createdById: user.id,
      ...dto,
      supplierTaxRegime: dto.supplierTaxRegime as any,
    });
  }

  @Get('orders')
  @RequirePermission('purchasing:order:read')
  @ApiOperation({ summary: 'List purchase orders' })
  async listOrders(@CurrentUser() user: any) {
    return this.orderService.findAll(user.effectiveTenantId);
  }

  @Get('metrics/delivery')
  @RequirePermission('purchasing:order:read')
  @ApiOperation({ summary: 'Supplier delivery-time metrics' })
  async deliveryMetrics(
    @CurrentUser() user: any,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.metricsService.getDeliveryMetrics(user.effectiveTenantId, from, to);
  }

  @Get('metrics/spend-by-category')
  @RequirePermission('purchasing:order:read')
  @ApiOperation({ summary: 'Purchase spend grouped by supplier category' })
  async spendByCategory(
    @CurrentUser() user: any,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.metricsService.getSpendByCategory(user.effectiveTenantId, from, to);
  }

  @Get('metrics/vendor-delivery/:vendorId')
  @RequirePermission('purchasing:order:read')
  @ApiOperation({ summary: 'Supplier delivery history' })
  async vendorDeliveryHistory(
    @CurrentUser() user: any,
    @Param('vendorId') vendorId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.metricsService.getVendorDeliveryHistory(user.effectiveTenantId, vendorId, from, to);
  }

  @Get('metrics/pending-deliveries')
  @RequirePermission('purchasing:order:read')
  @ApiOperation({ summary: 'Pending purchase order deliveries' })
  async pendingDeliveries(
    @CurrentUser() user: any,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.metricsService.getPendingDeliveries(user.effectiveTenantId, from, to);
  }

  @Get('orders/:id')
  @RequirePermission('purchasing:order:read')
  @ApiOperation({ summary: 'Get purchase order by ID' })
  async getOrder(@Param('id') id: string, @CurrentUser() user: any) {
    return this.orderService.findById(id, user.effectiveTenantId);
  }

  @Patch('orders/:id')
  @RequirePermission('purchasing:order:update')
  @ApiOperation({ summary: 'Update purchase order' })
  async updateOrder(
    @Param('id') id: string,
    @Body() dto: UpdatePurchaseOrderDto,
    @CurrentUser() user: any,
  ) {
    return this.orderService.update(id, dto, user.effectiveTenantId, user.id);
  }

  @Delete('orders/:id')
  @RequirePermission('purchasing:order:delete')
  @ApiOperation({ summary: 'Delete purchase order' })
  async deleteOrder(@Param('id') id: string, @CurrentUser() user: any) {
    return this.orderService.delete(id, user.effectiveTenantId);
  }

  @Patch('orders/:id/approve')
  @RequirePermission('purchasing:order:approve')
  @ApiOperation({ summary: 'Approve purchase order' })
  async approveOrder(
    @Param('id') id: string,
    @Body() body: { operationId?: string } = {},
    @CurrentUser() user: any,
  ) {
    return this.orderService.approve(id, user.effectiveTenantId, user.id, body?.operationId);
  }

  @Patch('orders/:id/in-transit')
  @RequirePermission('purchasing:order:receive')
  @ApiOperation({ summary: 'Mark approved purchase order as in transit' })
  async markInTransit(@Param('id') id: string, @CurrentUser() user: any) {
    return this.orderService.markInTransit(id, user.effectiveTenantId);
  }

  @Post('orders/:id/return')
  @RequirePermission('purchasing:order:return')
  @ApiOperation({ summary: 'Return items from a received purchase order' })
  async returnOrder(
    @Param('id') id: string,
    @Body() dto: CreatePurchaseReturnDto,
    @CurrentUser() user: any,
  ) {
    return this.orderService.returnOrder(id, { ...dto, userId: user.id }, user.effectiveTenantId);
  }

  @Patch('orders/:id/receive')
  @RequirePermission('purchasing:order:receive')
  @ApiOperation({ summary: 'Receive purchase order (partial or full)' })
  async receiveOrder(
    @Param('id') id: string,
    @Body() dto: ReceiveOrderDto,
    @CurrentUser() user: any,
  ) {
    return this.orderService.receive(id, dto, {
      tenantId: user.effectiveTenantId,
      userId: user.id,
    });
  }

  @Patch('orders/:id/receive/complete')
  @RequirePermission('purchasing:order:receive')
  @ApiOperation({ summary: 'Complete partial receive' })
  async completeReceive(
    @Param('id') id: string,
    @Body() dto: CompleteReceiveOrderDto,
    @CurrentUser() user: any,
  ) {
    return this.orderService.completeReceive(id, dto, {
      tenantId: user.effectiveTenantId,
      userId: user.id,
    });
  }

  @Patch('orders/:id/status')
  @RequirePermission('purchasing:order:update')
  @ApiOperation({ summary: 'Update purchase order status' })
  async updateOrderStatus(
    @Param('id') id: string,
    @Body() dto: UpdatePurchaseOrderStatusDto,
    @CurrentUser() user: any,
  ) {
    return this.orderService.transitionStatus(id, dto.status, user.effectiveTenantId, user.id);
  }

  @Post('invoices')
  @RequirePermission('purchasing:invoice:create')
  @ApiOperation({ summary: 'Create purchase invoice from a received purchase order' })
  async createInvoice(@Body() dto: CreatePurchaseInvoiceDto, @CurrentUser() user: any) {
    const { varianceReason, ...input } = dto;
    return this.invoiceService.create(
      {
        ...input,
        lines: input.lines.map((line) => ({
          ...line,
          documentLineId: line.documentLineId ?? line.purchaseOrderLineId ?? line.lineId!,
        })),
      },
      { ...this.invoiceActor(user), varianceReason },
    );
  }

  @Get('invoices')
  @RequirePermission('purchasing:invoice:read')
  @ApiOperation({ summary: 'List purchase invoices' })
  async listInvoices(@CurrentUser() user: any) {
    return this.invoiceService.findAll(user.effectiveTenantId);
  }

  @Get('invoices/:id')
  @RequirePermission('purchasing:invoice:read')
  @ApiOperation({ summary: 'Get purchase invoice by ID' })
  async getInvoice(@Param('id') id: string, @CurrentUser() user: any) {
    return this.invoiceService.findById(id, user.effectiveTenantId);
  }

  @Patch('invoices/:id/approve')
  @RequirePermission('purchasing:invoice:approve')
  @ApiOperation({ summary: 'Approve a purchase invoice after three-way match' })
  async approveInvoice(
    @Param('id') id: string,
    @Body() dto: ApprovePurchaseInvoiceDto,
    @CurrentUser() user: any,
  ) {
    return this.invoiceService.approve(id, {
      ...this.invoiceActor(user),
      varianceReason: dto.varianceReason,
    });
  }

  @Post('invoices/:id/payments')
  @RequirePermission('purchasing:invoice:pay')
  @ApiOperation({ summary: 'Register a purchase invoice payment' })
  async payInvoice(
    @Param('id') id: string,
    @Body() dto: PayPurchaseInvoiceDto,
    @CurrentUser() user: any,
  ) {
    return this.invoiceService.recordPayment(id, dto, this.invoiceActor(user));
  }

  @Post('invoices/:id/credits')
  @RequirePermission('purchasing:invoice:pay')
  @ApiOperation({ summary: 'Apply a supplier credit to a purchase invoice' })
  async creditInvoice(
    @Param('id') id: string,
    @Body() dto: CreditPurchaseInvoiceDto,
    @CurrentUser() user: any,
  ) {
    return this.invoiceService.applyCredit(id, dto, this.invoiceActor(user));
  }

  @Patch('invoices/:id/close')
  @RequirePermission('purchasing:invoice:close')
  @ApiOperation({ summary: 'Close a fully paid purchase invoice' })
  async closeInvoice(@Param('id') id: string, @CurrentUser() user: any) {
    return this.invoiceService.close(id, this.invoiceActor(user));
  }

  @Patch('invoices/:id/cancel')
  @RequirePermission('purchasing:invoice:update')
  @ApiOperation({ summary: 'Cancel a purchase invoice' })
  async cancelInvoice(
    @Param('id') id: string,
    @Body() dto: CancelPurchaseInvoiceDto,
    @CurrentUser() user: any,
  ) {
    return this.invoiceService.cancel(id, dto.reason, this.invoiceActor(user));
  }

  @Get('returns')
  @RequirePermission('purchasing:return:read')
  @ApiOperation({ summary: 'List purchase returns' })
  async listReturns(@CurrentUser() user: any) {
    return this.returnService.findAll(user.effectiveTenantId);
  }

  @Get('returns/:id')
  @RequirePermission('purchasing:return:read')
  @ApiOperation({ summary: 'Get purchase return by ID' })
  async getReturn(@Param('id') id: string, @CurrentUser() user: any) {
    return this.returnService.findById(id, user.effectiveTenantId);
  }

  @Patch('returns/:id/status')
  @RequirePermission('purchasing:return:update')
  @ApiOperation({ summary: 'Update purchase return status' })
  async updateReturnStatus(
    @Param('id') id: string,
    @Body() dto: UpdatePurchaseReturnStatusDto,
    @CurrentUser() user: any,
  ) {
    return this.returnService.updateStatus(id, dto.status, user.effectiveTenantId, user.id);
  }

  @Delete('returns/:id')
  @RequirePermission('purchasing:return:delete')
  @ApiOperation({ summary: 'Delete purchase return' })
  async deleteReturn(@Param('id') id: string, @CurrentUser() user: any) {
    return this.returnService.delete(id, user.effectiveTenantId);
  }

  @Get('partners/:partnerId/payment-currencies')
  @RequirePermission('client-vendor:vendor:read')
  @ApiOperation({ summary: 'List supplier payment currency policies' })
  async listPartnerPaymentCurrencies(
    @Param('partnerId') partnerId: string,
    @CurrentUser() user: any,
  ) {
    return this.supplierPolicies.list(user.effectiveTenantId, partnerId);
  }

  @Put('partners/:partnerId/payment-currencies/:currency')
  @RequirePermission('client-vendor:vendor:update')
  @ApiOperation({ summary: 'Create or update a supplier payment currency policy' })
  async upsertPartnerPaymentCurrency(
    @Param('partnerId') partnerId: string,
    @Param('currency') currency: string,
    @Body() dto: UpsertPartnerPaymentCurrencyDto,
    @CurrentUser() user: any,
  ) {
    return this.supplierPolicies.upsert(user.effectiveTenantId, partnerId, { ...dto, currency });
  }

  @Delete('partners/:partnerId/payment-currencies/:currency/:settlementCurrency')
  @RequirePermission('client-vendor:vendor:update')
  @ApiOperation({ summary: 'Remove a supplier payment currency policy' })
  async deletePartnerPaymentCurrencyOption(
    @Param('partnerId') partnerId: string,
    @Param('currency') currency: string,
    @Param('settlementCurrency') settlementCurrency: string,
    @CurrentUser() user: any,
  ) {
    return this.supplierPolicies.remove(
      user.effectiveTenantId,
      partnerId,
      currency,
      settlementCurrency,
    );
  }

  @Delete('partners/:partnerId/payment-currencies/:currency')
  @RequirePermission('client-vendor:vendor:update')
  @ApiOperation({ summary: 'Remove all supplier payment policies for a reference currency' })
  async deletePartnerPaymentCurrency(
    @Param('partnerId') partnerId: string,
    @Param('currency') currency: string,
    @CurrentUser() user: any,
  ) {
    return this.supplierPolicies.remove(user.effectiveTenantId, partnerId, currency);
  }
}
