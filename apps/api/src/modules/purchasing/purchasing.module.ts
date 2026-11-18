import { Module } from '@nestjs/common';
import { DocumentModule } from '@/modules/document-engine/infrastructure/document.module';
import { AuditModule } from '@/common/audit/audit.module';
import { LocalizationModule } from '@/modules/localization/localization.module';
import { PurchasingController } from './infrastructure/purchasing.controller';
import { PriceListController } from './infrastructure/price-list.controller';
import { PrismaPurchasingRepository } from './infrastructure/prisma-purchasing.repository';
import { PrismaPriceListRepository } from './infrastructure/prisma-price-list.repository';
import { PURCHASING_REPOSITORY } from './domain/purchasing.repository.interface';
import { PurchaseOrderService } from './application/purchase-order.service';
import { PurchasingFxService } from './application/purchasing-fx.service';
import { PurchasingFiscalService } from './application/purchasing-fiscal.service';
import { PurchaseReturnService } from './application/purchase-return.service';
import { PurchaseReceiveEventHandler } from './application/purchase-receive-event-handler';
import { PriceListService } from './application/price-list.service';
import { PurchasingMetricsService } from './application/purchasing-metrics.service';

@Module({
  imports: [DocumentModule, AuditModule, LocalizationModule],
  controllers: [PurchasingController, PriceListController],
  providers: [
    PurchaseOrderService,
    PurchasingFxService,
    PurchasingFiscalService,
    PurchaseReturnService,
    PurchaseReceiveEventHandler,
    PriceListService,
    PurchasingMetricsService,
    { provide: PURCHASING_REPOSITORY, useClass: PrismaPurchasingRepository },
    { provide: 'PriceListRepository', useClass: PrismaPriceListRepository },
  ],
  exports: [PURCHASING_REPOSITORY, 'PriceListRepository'],
})
export class PurchasingModule {}
