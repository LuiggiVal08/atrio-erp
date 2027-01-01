import { Module } from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { GeoModule } from '@/modules/geo/geo.module';

import { MinioStorageService } from '../reports/infrastructure/minio-storage.service';
import { BranchService } from './application/branch.service';
import { InventorySummaryService } from './application/inventory-summary.service';
import { ProductBrandService } from './application/product-brand.service';
import { ProductCategoryService } from './application/product-category.service';
import { ProductSupplierService } from './application/product-supplier.service';
import { ProductService } from './application/product.service';
import { ReorderPointService } from './application/reorder-point.service';
import { StockEventHandler } from './application/stock-event-handler';
import { StockService } from './application/stock.service';
import { StorageLocationService } from './application/storage-location.service';
import { TransferService } from './application/transfer.service';
import { WarehouseService } from './application/warehouse.service';
import { CycleCountService } from './application/cycle-count.service';
import { CycleCountController } from './infrastructure/cycle-count.controller';
import { PRODUCT_SUPPLIER_REPOSITORY } from './domain/product-supplier.repository.interface';
import { InventoryController } from './infrastructure/inventory.controller';
import { PrismaInventoryRepository } from './infrastructure/prisma-inventory.repository';
import { PrismaProductSupplierRepository } from './infrastructure/prisma-product-supplier.repository';
import { ProductBrandImageController } from './infrastructure/product-brand-image.controller';
import { ProductCategoryImageController } from './infrastructure/product-category-image.controller';
import { ProductImageController } from './infrastructure/product-image.controller';
import { ProductSupplierController } from './infrastructure/product-supplier.controller';

@Module({
  imports: [GeoModule],
  controllers: [
    InventoryController,
    ProductImageController,
    ProductBrandImageController,
    ProductCategoryImageController,
    ProductSupplierController,
    CycleCountController,
  ],
  providers: [
    ProductCategoryService,
    ProductService,
    WarehouseService,
    StorageLocationService,
    BranchService,
    StockService,
    StockEventHandler,
    TransferService,
    ReorderPointService,
    InventorySummaryService,
    ProductBrandService,
    ProductSupplierService,
    MinioStorageService,
    OperationIdempotencyService,
    CycleCountService,
    { provide: 'InventoryRepository', useClass: PrismaInventoryRepository },
    { provide: PRODUCT_SUPPLIER_REPOSITORY, useClass: PrismaProductSupplierRepository },
  ],
  exports: ['InventoryRepository', PRODUCT_SUPPLIER_REPOSITORY, CycleCountService],
})
export class InventoryModule {}
