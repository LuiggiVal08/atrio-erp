import { ProductionEntryData } from './production-entry.entity';

export interface ProductionRepository {
  create(entry: ProductionEntryData): Promise<ProductionEntryData>;
  findAll(tenantId: string): Promise<ProductionEntryData[]>;
  findById(tenantId: string, id: string): Promise<ProductionEntryData | null>;
  findByOperationKey(tenantId: string, operationKey: string): Promise<ProductionEntryData | null>;
  post(tenantId: string, id: string, userId?: string): Promise<ProductionEntryData>;
  cancel(tenantId: string, id: string): Promise<ProductionEntryData>;
}

export const PRODUCTION_REPOSITORY = 'ProductionRepository';
