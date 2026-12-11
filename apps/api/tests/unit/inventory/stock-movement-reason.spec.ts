import {
  resolveSaleMovementReason,
  resolveStockMovementReason,
} from '../../../src/modules/inventory/domain/stock-movement-reason';

describe('stock movement reasons', () => {
  it('maps operational reference types to the closed kardex list', () => {
    expect(resolveStockMovementReason('purchase_order', 'in')).toBe('PURCHASE_IN');
    expect(resolveStockMovementReason('production_output', 'in')).toBe('PRODUCTION_OUTPUT');
    expect(resolveStockMovementReason('production_consumption', 'out')).toBe(
      'PRODUCTION_CONSUMPTION',
    );
    expect(resolveStockMovementReason('production_shrinkage', 'out')).toBe('SHRINKAGE');
    expect(resolveStockMovementReason('transfer_dispatch', 'out')).toBe('TRANSFER_OUT');
    expect(resolveStockMovementReason('transfer_receipt', 'in')).toBe('TRANSFER_IN');
  });

  it('derives the sale reason from the inventory behavior', () => {
    expect(resolveSaleMovementReason('RESALE')).toBe('SALE_RESALE');
    expect(resolveSaleMovementReason('INPUT')).toBe('SALE_INPUT');
    expect(resolveSaleMovementReason('ELABORATED')).toBe('SALE_ELABORATED');
    expect(resolveSaleMovementReason('SERVICE')).toBeNull();
  });

  it('defaults manual adjustments to the closed list', () => {
    expect(resolveStockMovementReason('adjustment', 'in')).toBe('ADJUSTMENT_IN');
    expect(resolveStockMovementReason('adjustment', 'out')).toBe('ADJUSTMENT_OUT');
  });
});
