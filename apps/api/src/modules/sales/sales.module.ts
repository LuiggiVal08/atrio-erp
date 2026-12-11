import { Module } from '@nestjs/common';
import { CashPaymentsModule } from '@/modules/cash-payments/cash-payments.module';
import { SalesController } from './infrastructure/sales.controller';
import { PrismaSalesRepository } from './infrastructure/prisma-sales.repository';
import { PrismaCommissionRepository } from './infrastructure/prisma-commission.repository';
import { PrismaSalesReturnRepository } from './infrastructure/prisma-sales-return.repository';
import { SalesOrderService } from './application/sales-order.service';
import { SalesInvoiceService } from './application/sales-invoice.service';
import { CommissionService } from './application/commission.service';
import { SalesReturnService } from './application/sales-return.service';
import { SalesPriceListService } from './application/sales-price-list.service';
import { AdvancePaymentService } from './application/advance-payment.service';

@Module({
  imports: [CashPaymentsModule],
  controllers: [SalesController],
  providers: [
    SalesOrderService,
    SalesInvoiceService,
    CommissionService,
    SalesReturnService,
    SalesPriceListService,
    AdvancePaymentService,
    { provide: 'SalesRepository', useClass: PrismaSalesRepository },
    { provide: 'CommissionRepository', useClass: PrismaCommissionRepository },
    { provide: 'SalesReturnRepository', useClass: PrismaSalesReturnRepository },
  ],
  exports: [
    'SalesRepository',
    'CommissionRepository',
    'SalesReturnRepository',
    SalesPriceListService,
    AdvancePaymentService,
  ],
})
export class SalesModule {}
