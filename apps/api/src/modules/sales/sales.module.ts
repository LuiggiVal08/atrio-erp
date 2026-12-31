import { Module } from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { CashPaymentsModule } from '@/modules/cash-payments/cash-payments.module';
import { DocumentModule } from '@/modules/document-engine/infrastructure/document.module';
import { InventoryModule } from '@/modules/inventory/inventory.module';

import { AdvancePaymentService } from './application/advance-payment.service';
import { CommissionService } from './application/commission.service';
import { SalesInvoiceService } from './application/sales-invoice.service';
import { SalesOrderService } from './application/sales-order.service';
import { SalesPriceListService } from './application/sales-price-list.service';
import { SalesReturnService } from './application/sales-return.service';
import { PrismaCommissionRepository } from './infrastructure/prisma-commission.repository';
import { PrismaSalesReturnRepository } from './infrastructure/prisma-sales-return.repository';
import { PrismaSalesRepository } from './infrastructure/prisma-sales.repository';
import { SalesController } from './infrastructure/sales.controller';

@Module({
  imports: [CashPaymentsModule, InventoryModule, DocumentModule],
  controllers: [SalesController],
  providers: [
    SalesOrderService,
    SalesInvoiceService,
    CommissionService,
    SalesReturnService,
    SalesPriceListService,
    AdvancePaymentService,
    OperationIdempotencyService,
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
