import { ProductSupplier } from './product-supplier.entity';

export const PRODUCT_SUPPLIER_REPOSITORY = 'PRODUCT_SUPPLIER_REPOSITORY';

export interface CreateProductSupplierData {
  supplierId: string;
  supplierSku?: string | null;
  unitCost?: number | null;
  lastCost?: number | null;
  leadTimeDays?: number | null;
  isPrimary?: boolean;
  isActive?: boolean;
  priority?: number;
}

export interface UpdateProductSupplierData {
  supplierSku?: string | null;
  unitCost?: number | null;
  lastCost?: number | null;
  leadTimeDays?: number | null;
  isPrimary?: boolean;
  isActive?: boolean;
  priority?: number;
}

export interface ProductSupplierRepository {
  findByProduct(tenantId: string, productId: string): Promise<ProductSupplier[]>;
  findOne(tenantId: string, productId: string, supplierId: string): Promise<ProductSupplier | null>;
  upsert(
    tenantId: string,
    productId: string,
    data: CreateProductSupplierData,
  ): Promise<ProductSupplier>;
  update(
    tenantId: string,
    productId: string,
    supplierId: string,
    data: UpdateProductSupplierData,
  ): Promise<ProductSupplier>;
  setPrimary(tenantId: string, productId: string, supplierId: string): Promise<void>;
  remove(tenantId: string, productId: string, supplierId: string): Promise<void>;
}
