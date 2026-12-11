import { Module } from '@nestjs/common';
import { InventoryController } from './infrastructure/inventory.controller';
import { ProductImageController } from './infrastructure/product-image.controller';
import { ProductBrandImageController } from './infrastructure/product-brand-image.controller';
import { ProductCategoryImageController } from './infrastructure/product-category-image.controller';
import { MinioStorageService } from '../reports/infrastructure/minio-storage.service';
import { PrismaInventoryRepository } from './infrastructure/prisma-inventory.repository';
import { ProductCategoryService } from './application/product-category.service';
import { ProductService } from './application/product.service';
import { WarehouseService } from './application/warehouse.service';
import { StorageLocationService } from './application/storage-location.service';
import { BranchService } from './application/branch.service';
import { StockService } from './application/stock.service';
import { StockEventHandler } from './application/stock-event-handler';
import { TransferService } from './application/transfer.service';
import { ReorderPointService } from './application/reorder-point.service';
import { InventorySummaryService } from './application/inventory-summary.service';
import { ProductBrandService } from './application/product-brand.service';
import { ProductSupplierService } from './application/product-supplier.service';
import { ProductSupplierController } from './infrastructure/product-supplier.controller';
import { PrismaProductSupplierRepository } from './infrastructure/prisma-product-supplier.repository';
import { PRODUCT_SUPPLIER_REPOSITORY } from './domain/product-supplier.repository.interface';
import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { GeoModule } from '@/modules/geo/geo.module';

@Module({
  imports: [GeoModule],
  controllers: [
    InventoryController,
    ProductImageController,
    ProductBrandImageController,
    ProductCategoryImageController,
    ProductSupplierController,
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
    { provide: 'InventoryRepository', useClass: PrismaInventoryRepository },
    { provide: PRODUCT_SUPPLIER_REPOSITORY, useClass: PrismaProductSupplierRepository },
  ],
  exports: ['InventoryRepository', PRODUCT_SUPPLIER_REPOSITORY],
})
export class InventoryModule {}
