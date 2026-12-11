import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import { ProductSupplier } from '../domain/product-supplier.entity';
import {
  CreateProductSupplierData,
  PRODUCT_SUPPLIER_REPOSITORY,
  ProductSupplierRepository,
  UpdateProductSupplierData,
} from '../domain/product-supplier.repository.interface';

@Injectable()
export class ProductSupplierService {
  constructor(
    @Inject(PRODUCT_SUPPLIER_REPOSITORY)
    private readonly repository: ProductSupplierRepository,
  ) {}

  async findAll(tenantId: string, productId: string): Promise<ProductSupplier[]> {
    return this.repository.findByProduct(tenantId, productId);
  }

  async create(
    tenantId: string,
    productId: string,
    data: CreateProductSupplierData,
  ): Promise<ProductSupplier> {
    this.assertData(data);
    return this.repository.upsert(tenantId, productId, data);
  }

  async update(
    tenantId: string,
    productId: string,
    supplierId: string,
    data: UpdateProductSupplierData,
  ): Promise<ProductSupplier> {
    this.assertData(data);
    return this.repository.update(tenantId, productId, supplierId, data);
  }

  async setPrimary(tenantId: string, productId: string, supplierId: string): Promise<void> {
    return this.repository.setPrimary(tenantId, productId, supplierId);
  }

  async remove(tenantId: string, productId: string, supplierId: string): Promise<void> {
    return this.repository.remove(tenantId, productId, supplierId);
  }

  private assertData(data: CreateProductSupplierData | UpdateProductSupplierData): void {
    if ('isPrimary' in data && data.isPrimary === true && data.isActive === false) {
      throw new BadRequestException('El proveedor principal debe estar activo');
    }
    for (const [field, value] of [
      ['unitCost', data.unitCost],
      ['lastCost', data.lastCost],
      ['leadTimeDays', data.leadTimeDays],
    ] as const) {
      if (value !== undefined && value !== null && (!Number.isFinite(value) || value < 0)) {
        throw new BadRequestException(`${field} must be a non-negative number`);
      }
    }
  }
}
