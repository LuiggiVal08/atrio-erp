import { Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DocumentModule } from '@/modules/document-engine/infrastructure/document.module';
import { AuditModule } from '@/common/audit/audit.module';
import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { LocalizationModule } from '@/modules/localization/localization.module';
import { InventoryModule } from '@/modules/inventory/inventory.module';
import { CashPaymentsModule } from '@/modules/cash-payments/cash-payments.module';
import { PurchasingController } from './infrastructure/purchasing.controller';
import { PriceListController } from './infrastructure/price-list.controller';
import { SupplierProductPriceController } from './infrastructure/supplier-product-price.controller';
import { PrismaPurchasingRepository } from './infrastructure/prisma-purchasing.repository';
import { PrismaPriceListRepository } from './infrastructure/prisma-price-list.repository';
import { PURCHASING_REPOSITORY } from './domain/purchasing.repository.interface';
import { PurchaseOrderService } from './application/purchase-order.service';
import { PurchasingFxService } from './application/purchasing-fx.service';
import { PurchasingFiscalService } from './application/purchasing-fiscal.service';
import { PurchaseReturnService } from './application/purchase-return.service';
import { PurchaseReceiveEventHandler } from './application/purchase-receive-event-handler';
import { PurchasingOutboxProcessor } from './application/purchasing-outbox.processor';
import { PriceListService } from './application/price-list.service';
import { PurchasingMetricsService } from './application/purchasing-metrics.service';
import { PurchaseInvoiceService } from './application/purchase-invoice.service';
import { SupplierPaymentPolicyService } from './application/supplier-payment-policy.service';
import { ThreeWayMatchService } from './application/three-way-match.service';
import { SupplierProductPriceService } from './application/supplier-product-price.service';

@Module({
  imports: [
    DocumentModule,
    AuditModule,
    LocalizationModule,
    InventoryModule,
    CashPaymentsModule,
    BullModule.registerQueue({ name: 'purchasing-outbox' }),
  ],
  controllers: [PurchasingController, PriceListController, SupplierProductPriceController],
  providers: [
    PurchaseOrderService,
    PurchasingFxService,
    PurchasingFiscalService,
    PurchaseReturnService,
    PurchaseReceiveEventHandler,
    PurchasingOutboxProcessor,
    PriceListService,
    PurchasingMetricsService,
    ThreeWayMatchService,
    PurchaseInvoiceService,
    OperationIdempotencyService,
    SupplierPaymentPolicyService,
    SupplierProductPriceService,
    { provide: PURCHASING_REPOSITORY, useClass: PrismaPurchasingRepository },
    { provide: 'PriceListRepository', useClass: PrismaPriceListRepository },
  ],
  exports: [PURCHASING_REPOSITORY, 'PriceListRepository'],
})
export class PurchasingModule implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PurchasingModule.name);

  constructor(@InjectQueue('purchasing-outbox') private readonly outboxQueue: Queue) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.outboxQueue.add(
        'publish-pending',
        {},
        {
          repeat: { every: 1000 },
          jobId: 'purchasing-outbox:poll',
        },
      );
    } catch (error) {
      this.logger.warn('Could not register purchasing outbox poller', error);
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.outboxQueue.close();
    } catch (error) {
      this.logger.warn('Could not close purchasing outbox queue', error);
    }
  }
}
