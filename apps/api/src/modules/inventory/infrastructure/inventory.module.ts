import { Module } from '@nestjs/common';
import { AIProvidersModule } from '@/core/ai-providers/infrastructure/ai-providers.module';
import { MetricsModule } from '@/common/metrics/metrics.module';
import { EnrichProductUseCase } from '../application/enrich-product.use-case';
import { ReadProductPhotoUseCase } from '../application/read-product-photo.use-case';
import { InventoryPhotoVisionAdapter } from './inventory-photo-vision.adapter';
import { InventoryAiController } from './inventory-ai.controller';
import { InventoryController } from './inventory.controller';

@Module({
  imports: [AIProvidersModule, MetricsModule],
  controllers: [InventoryController, InventoryAiController],
  providers: [EnrichProductUseCase, ReadProductPhotoUseCase, InventoryPhotoVisionAdapter],
  exports: [EnrichProductUseCase, ReadProductPhotoUseCase, InventoryPhotoVisionAdapter],
})
export class InventoryModule {}
