import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import { InventoryRepository } from '../domain/inventory.repository.interface';
import { ProductInventoryBehavior } from '../domain/product.entity';

const BEHAVIORS: ProductInventoryBehavior[] = ['RESALE', 'INPUT', 'ELABORATED', 'SERVICE'];
const INPUT_BEHAVIORS = ['SOLO_CONSUMO', 'SOLO_VENTA', 'AMBOS'];

@Injectable()
export class ProductService {
  constructor(@Inject('InventoryRepository') private readonly repo: InventoryRepository) {}

  async create(data: {
    tenantId: string;
    sku: string;
    barcode?: string;
    name: string;
    description?: string;
    categoryId?: string;
    unitPrice: number;
    costPrice: number;
    taxId?: string;
    isService?: boolean;
    inventoryBehavior?: ProductInventoryBehavior;
    inputBehavior?: string;
    blockOnNoStock?: boolean;
    brandId?: string;
    baseUnit?: string;
    purchaseUnit?: string;
    conversionFactor?: number;
    minStock?: number;
    maxStock?: number;
    reorderPoint?: number;
    primarySupplierId?: string;
    supplierSku?: string;
    minMarginPercent?: number;
    pricingMode?: 'FIJO' | 'POR_HORA' | 'POR_UNIDAD';
    rate?: number;
  }) {
    if (!data.tenantId) throw new BadRequestException('Tenant context is required');
    this.normalizeBehavior(data);
    this.validateValues(data);
    try {
      return await this.repo.createProduct(data);
    } catch (error: any) {
      if (error?.code === 'P2002') throw new ConflictException('SKU or barcode already exists');
      throw error;
    }
  }

  async findAll(
    tenantId: string,
    filter?: {
      categoryId?: string;
      brandId?: string;
      isActive?: boolean;
      search?: string;
      supplierId?: string;
      sellableOnly?: boolean;
      page?: number;
      pageSize?: number;
      sortBy?: string;
      sortDir?: 'asc' | 'desc';
    },
  ) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    return this.repo.findAllProducts(tenantId, filter);
  }

  async findById(tenantId: string, id: string) {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const product = await this.repo.findProductById(id, tenantId);
    if (!product || product.tenantId !== tenantId) throw new NotFoundException('Product not found');
    return product;
  }

  async update(tenantId: string, id: string, data: any, userId?: string) {
    const existing = await this.findById(tenantId, id);
    this.normalizeBehavior(data, existing.inventoryBehavior, (existing as any).inputBehavior);
    this.validateValues({ ...existing, ...data });
    try {
      return await this.repo.updateProduct(id, data, tenantId, userId);
    } catch (error: any) {
      if (error?.code === 'P2002') throw new ConflictException('SKU or barcode already exists');
      throw error;
    }
  }

  async generateBarcode(tenantId: string, id: string) {
    try {
      return await this.repo.generateProductBarcode(tenantId, id);
    } catch (error: any) {
      if (error?.code === 'P2002') throw new ConflictException('Barcode already exists');
      throw error;
    }
  }

  async softDelete(tenantId: string, id: string) {
    await this.findById(tenantId, id);
    return this.repo.softDeleteProduct(id, tenantId);
  }

  private normalizeBehavior(
    data: any,
    fallback: ProductInventoryBehavior = 'RESALE',
    fallbackInputBehavior = 'AMBOS',
  ) {
    if (data.inventoryBehavior !== undefined && !BEHAVIORS.includes(data.inventoryBehavior))
      throw new BadRequestException('Invalid inventory behavior');
    const behavior =
      data.inventoryBehavior ??
      (data.isService !== undefined ? (data.isService ? 'SERVICE' : 'RESALE') : fallback);
    data.inventoryBehavior = behavior;
    data.isService = behavior === 'SERVICE';
    if (behavior === 'INPUT') {
      const inputBehavior = data.inputBehavior ?? fallbackInputBehavior;
      if (!INPUT_BEHAVIORS.includes(inputBehavior))
        throw new BadRequestException('Invalid input behavior');
      data.inputBehavior = inputBehavior;
      data.isSellable = inputBehavior !== 'SOLO_CONSUMO';
    } else {
      delete data.inputBehavior;
      data.isSellable = true;
    }
  }

  private validateValues(data: any) {
    if (data.blockOnNoStock !== undefined && typeof data.blockOnNoStock !== 'boolean')
      throw new BadRequestException('blockOnNoStock must be a boolean');
    for (const field of ['unitPrice', 'costPrice', 'minStock', 'reorderPoint']) {
      if (data[field] !== undefined && (!Number.isFinite(data[field]) || data[field] < 0))
        throw new BadRequestException(`${field} must be >= 0 and finite`);
    }
    if (
      data.conversionFactor !== undefined &&
      (!Number.isFinite(data.conversionFactor) || data.conversionFactor <= 0)
    )
      throw new BadRequestException('Conversion factor must be positive');
    if (
      data.maxStock !== undefined &&
      data.maxStock !== null &&
      (!Number.isFinite(data.maxStock) ||
        data.maxStock < Math.max(data.minStock ?? 0, data.reorderPoint ?? 0))
    )
      throw new BadRequestException('Maximum stock must cover minimum and reorder point');
    if (
      data.minMarginPercent !== undefined &&
      data.minMarginPercent !== null &&
      (!Number.isFinite(data.minMarginPercent) ||
        data.minMarginPercent < 0 ||
        data.minMarginPercent > 100)
    )
      throw new BadRequestException('minMarginPercent must be between 0 and 100');
    if (
      data.pricingMode !== undefined &&
      !['FIJO', 'POR_HORA', 'POR_UNIDAD'].includes(data.pricingMode)
    )
      throw new BadRequestException('Invalid pricing mode');
    if (data.pricingMode === 'POR_HORA' && (!Number.isFinite(data.rate) || Number(data.rate) <= 0))
      throw new BadRequestException('Hourly pricing requires a positive rate');
  }
}
