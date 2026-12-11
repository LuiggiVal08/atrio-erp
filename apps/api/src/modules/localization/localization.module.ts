import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';

import { NotificationsModule } from '@/modules/notifications/notifications.module';

import { BaseCurrencyChangeService } from './application/base-currency-change.service';
import { CurrencyConfigService } from './application/currency-config.service';
import { CurrencyRateService } from './application/currency-rate.service';
import { ExchangeRateMonitorScheduler } from './application/exchange-rate-monitor.scheduler';
import { ExchangeRateMonitorService } from './application/exchange-rate-monitor.service';
import { ExchangeRateSyncService } from './application/exchange-rate-sync.service';
import { FrankfurterProvider } from './application/frankfurter-provider';
import { LocalizationTaxService } from './application/localization-tax.service';
import { OpenErApiProvider } from './application/open-er-api-provider';
import { TaxPolicyService } from './application/tax-policy.service';
import { LocalizationController } from './infrastructure/localization.controller';
import { PrismaLocalizationRepository } from './infrastructure/prisma-localization.repository';
import { ExchangeRateMonitorProcessor } from './jobs/exchange-rate-monitor.processor';

@Module({
  imports: [NotificationsModule, BullModule.registerQueue({ name: 'exchange-rate-monitor' })],
  controllers: [LocalizationController],
  providers: [
    LocalizationTaxService,
    TaxPolicyService,
    CurrencyRateService,
    CurrencyConfigService,
    ExchangeRateSyncService,
    ExchangeRateMonitorService,
    ExchangeRateMonitorScheduler,
    ExchangeRateMonitorProcessor,
    BaseCurrencyChangeService,
    OpenErApiProvider,
    FrankfurterProvider,
    { provide: 'LocalizationRepository', useClass: PrismaLocalizationRepository },
  ],
  exports: ['LocalizationRepository', CurrencyRateService, CurrencyConfigService, TaxPolicyService],
})
export class LocalizationModule {}
