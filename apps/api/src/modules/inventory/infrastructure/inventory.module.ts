import { Module } from '@nestjs/common';

import { MetricsModule } from '@/common/metrics/metrics.module';
import { AIProvidersModule } from '@/core/ai-providers/infrastructure/ai-providers.module';

import { EnrichProductUseCase } from '../application/enrich-product.use-case';
import { ReadProductPhotoUseCase } from '../application/read-product-photo.use-case';
import { InventoryAiController } from './inventory-ai.controller';
import { InventoryPhotoVisionAdapter } from './inventory-photo-vision.adapter';
import { InventoryController } from './inventory.controller';

@Module({
  imports: [AIProvidersModule, MetricsModule],
  controllers: [InventoryController, InventoryAiController],
  providers: [EnrichProductUseCase, ReadProductPhotoUseCase, InventoryPhotoVisionAdapter],
  exports: [EnrichProductUseCase, ReadProductPhotoUseCase, InventoryPhotoVisionAdapter],
})
export class InventoryModule {}
