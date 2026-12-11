import { Module } from '@nestjs/common';

import { AuditModule } from '@/common/audit/audit.module';
import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { MetricsModule } from '@/common/metrics/metrics.module';
import { CashPaymentsModule } from '@/modules/cash-payments/cash-payments.module';
import { DocumentModule } from '@/modules/document-engine/infrastructure/document.module';
import { LocalizationModule } from '@/modules/localization/localization.module';
import { PrismaSalesRepository } from '@/modules/sales/infrastructure/prisma-sales.repository';
import { SalesModule } from '@/modules/sales/sales.module';

import { PosSaleService } from './application/pos-sale.service';
import { PosSessionService } from './application/pos-session.service';
import { QuickSaleService } from './application/quick-sale.service';
import { PosSaleController } from './infrastructure/pos-sale.controller';
import { PosController } from './infrastructure/pos.controller';
import { PrismaPosRepository } from './infrastructure/prisma-pos.repository';

@Module({
  imports: [
    DocumentModule,
    MetricsModule,
    AuditModule,
    CashPaymentsModule,
    LocalizationModule,
    SalesModule,
  ],
  controllers: [PosController, PosSaleController],
  providers: [
    PosSessionService,
    QuickSaleService,
    PosSaleService,
    OperationIdempotencyService,
    { provide: 'PosRepository', useClass: PrismaPosRepository },
    { provide: 'SalesRepository', useClass: PrismaSalesRepository },
  ],
  exports: ['PosRepository', 'SalesRepository'],
})
export class PosModule {}
