export interface ProductSupplier {
  id: string;
  productId: string;
  supplierId: string;
  supplierSku: string | null;
  unitCost: number | null;
  lastCost: number | null;
  leadTimeDays: number | null;
  isPrimary: boolean;
  isActive: boolean;
  priority: number;
  createdAt: Date;
  supplierName?: string;
}
