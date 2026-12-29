import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';

import { AuditModule } from '@/common/audit/audit.module';
import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { MetricsModule } from '@/common/metrics/metrics.module';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { GenerateChatCompletionUseCase } from '@/core/ai-providers/application/generate-chat-completion.use-case';
import { AIProvidersModule } from '@/core/ai-providers/infrastructure/ai-providers.module';
import { CashPaymentsModule } from '@/modules/cash-payments/cash-payments.module';
import { DocumentModule } from '@/modules/document-engine/infrastructure/document.module';
import { InventoryModule } from '@/modules/inventory/inventory.module';
import { LocalizationModule } from '@/modules/localization/localization.module';

import { CategorizePurchaseLineUseCase } from './application/categorize-purchase-line.use-case';
import { PriceListService } from './application/price-list.service';
import { PurchaseInvoiceService } from './application/purchase-invoice.service';
import { PurchaseOrderService } from './application/purchase-order.service';
import { PurchaseReceiveEventHandler } from './application/purchase-receive-event-handler';
import { PurchaseReturnService } from './application/purchase-return.service';
import { PurchasingFiscalService } from './application/purchasing-fiscal.service';
import { PurchasingFxService } from './application/purchasing-fx.service';
import { PurchasingMetricsService } from './application/purchasing-metrics.service';
import { PurchasingOutboxProcessor } from './application/purchasing-outbox.processor';
import { SupplierPaymentPolicyService } from './application/supplier-payment-policy.service';
import { SupplierProductPriceService } from './application/supplier-product-price.service';
import { ThreeWayMatchService } from './application/three-way-match.service';
import { PURCHASING_REPOSITORY } from './domain/purchasing.repository.interface';
import { PriceListController } from './infrastructure/price-list.controller';
import { PrismaPriceListRepository } from './infrastructure/prisma-price-list.repository';
import { PrismaPurchasingRepository } from './infrastructure/prisma-purchasing.repository';
import { PurchasingAiController } from './infrastructure/purchasing-ai.controller';
import { PurchasingController } from './infrastructure/purchasing.controller';
import { SupplierProductPriceController } from './infrastructure/supplier-product-price.controller';

@Module({
  imports: [
    DocumentModule,
    AuditModule,
    LocalizationModule,
    InventoryModule,
    CashPaymentsModule,
    AIProvidersModule,
    MetricsModule,
    BullModule.registerQueue({ name: 'purchasing-outbox' }),
  ],
  controllers: [
    PurchasingController,
    PriceListController,
    SupplierProductPriceController,
    PurchasingAiController,
  ],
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
    CategorizePurchaseLineUseCase,
    GenerateChatCompletionUseCase,
    AIAssistantFlagService,
    { provide: PURCHASING_REPOSITORY, useClass: PrismaPurchasingRepository },
    { provide: 'PriceListRepository', useClass: PrismaPriceListRepository },
  ],
  exports: [PURCHASING_REPOSITORY, 'PriceListRepository', PurchaseOrderService],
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
