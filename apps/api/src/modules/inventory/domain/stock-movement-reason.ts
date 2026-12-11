import { ProductInventoryBehavior } from './product.entity';

export type StockMovementReason =
  | 'PURCHASE_IN'
  | 'PRODUCTION_OUTPUT'
  | 'PRODUCTION_CONSUMPTION'
  | 'SHRINKAGE'
  | 'SALE_RESALE'
  | 'SALE_ELABORATED'
  | 'SALE_INPUT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT';

const REASON_BY_REFERENCE: Record<string, StockMovementReason> = {
  purchase_order: 'PURCHASE_IN',
  purchase_invoice: 'PURCHASE_IN',
  production_output: 'PRODUCTION_OUTPUT',
  production_consumption: 'PRODUCTION_CONSUMPTION',
  production_shrinkage: 'SHRINKAGE',
  shrinkage: 'SHRINKAGE',
  transfer_dispatch: 'TRANSFER_OUT',
  transfer_receipt: 'TRANSFER_IN',
};

export function resolveSaleMovementReason(
  behavior: ProductInventoryBehavior,
): StockMovementReason | null {
  if (behavior === 'RESALE') return 'SALE_RESALE';
  if (behavior === 'INPUT') return 'SALE_INPUT';
  if (behavior === 'ELABORATED') return 'SALE_ELABORATED';
  return null;
}

export function resolveStockMovementReason(
  referenceType: string | null | undefined,
  type: string,
): StockMovementReason {
  if (referenceType && REASON_BY_REFERENCE[referenceType])
    return REASON_BY_REFERENCE[referenceType];
  if (referenceType?.startsWith('sales_')) return 'SALE_RESALE';
  return type === 'out' ? 'ADJUSTMENT_OUT' : 'ADJUSTMENT_IN';
}
