import { Module } from '@nestjs/common';
import { AIProvidersModule } from '@/core/ai-providers/infrastructure/ai-providers.module';
import { MetricsModule } from '@/common/metrics/metrics.module';
import { EnrichProductUseCase } from '../application/enrich-product.use-case';
import { InventoryAiController } from './inventory-ai.controller';
import { InventoryController } from './inventory.controller';

@Module({
  imports: [AIProvidersModule, MetricsModule],
  controllers: [InventoryController, InventoryAiController],
  providers: [EnrichProductUseCase],
  exports: [EnrichProductUseCase],
})
export class InventoryModule {}
