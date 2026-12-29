import { Module } from '@nestjs/common';

import { BusinessMetricsService } from '@/common/metrics/business-metrics.service';
import { MetricsModule } from '@/common/metrics/metrics.module';
import { AIAssistantFlagService } from '@/core/ai-providers/application/ai-assistant-flag.service';
import { GenerateChatCompletionUseCase } from '@/core/ai-providers/application/generate-chat-completion.use-case';
import { AIProvidersModule } from '@/core/ai-providers/infrastructure/ai-providers.module';
import { BusinessPartnersModule } from '@/core/business-partners/infrastructure/business-partners.module';

import { ClientInsightsService } from './application/client-insights.service';
import { ClientService } from './application/client.service';
import { DraftContactMessageUseCase } from './application/draft-contact-message.use-case';
import { VendorService } from './application/vendor.service';
import { ClientVendorAiController } from './infrastructure/client-vendor-ai.controller';
import { ClientVendorController } from './infrastructure/client-vendor.controller';
import { COMPATIBILITY_METRICS_REPOSITORY } from './infrastructure/compatibility-metrics.repository.interface';
import { CompatibilityMetricsService } from './infrastructure/compatibility-metrics.service';
import { LegacyApiInterceptor } from './infrastructure/legacy-api.interceptor';
import { PartnerCompatibilityAdapter } from './infrastructure/partner-compatibility.adapter';
import { PartnerToClientMapper } from './infrastructure/partner-to-client.mapper';
import { PartnerToVendorMapper } from './infrastructure/partner-to-vendor.mapper';

@Module({
  imports: [BusinessPartnersModule, AIProvidersModule, MetricsModule],
  controllers: [ClientVendorController, ClientVendorAiController],
  providers: [
    ClientService,
    ClientInsightsService,
    VendorService,
    DraftContactMessageUseCase,
    GenerateChatCompletionUseCase,
    AIAssistantFlagService,
    BusinessMetricsService,
    PartnerToClientMapper,
    PartnerToVendorMapper,
    { provide: COMPATIBILITY_METRICS_REPOSITORY, useClass: CompatibilityMetricsService },
    LegacyApiInterceptor,
    { provide: 'ClientVendorRepository', useClass: PartnerCompatibilityAdapter },
  ],
  exports: ['ClientVendorRepository'],
})
export class ClientVendorModule {}
