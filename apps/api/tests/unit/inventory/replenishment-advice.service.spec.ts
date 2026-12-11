import { ReorderPointService } from '../../../src/modules/inventory/application/reorder-point.service';
import { InventoryRepository } from '../../../src/modules/inventory/domain/inventory.repository.interface';

describe('ReorderPointService.getReplenishmentAdvice', () => {
  const alert = {
    productId: 'p1',
    warehouseId: 'w1',
    currentQuantity: 2,
    minQuantity: 5,
    maxQuantity: 42,
    suggestedQuantity: 40,
    productName: 'Cemento',
    productSku: 'CEM-001',
    warehouseName: 'Central',
  };

  function serviceWith(balances: any[], reorderPoints: any[] = []) {
    const repo = {
      findLowStock: jest.fn().mockResolvedValue([alert]),
      findStockBalances: jest.fn().mockResolvedValue(balances),
      findReorderPointsByTenant: jest.fn().mockResolvedValue(reorderPoints),
    };
    return { service: new ReorderPointService(repo as unknown as InventoryRepository), repo };
  }

  it('prefers surplus stock and buys only the uncovered remainder', async () => {
    const { service } = serviceWith(
      [
        {
          productId: 'p1',
          warehouseId: 'w1',
          quantity: 2,
          committedQuantity: 0,
          product: {},
          warehouse: { name: 'Central' },
        },
        {
          productId: 'p1',
          warehouseId: 'w2',
          quantity: 30,
          committedQuantity: 5,
          product: { reorderPoint: 4, minStock: 2 },
          warehouse: { name: 'Norte' },
        },
        {
          productId: 'p1',
          warehouseId: 'w3',
          quantity: 14,
          committedQuantity: 0,
          product: { reorderPoint: 5, minStock: 3 },
          warehouse: { name: 'Sur' },
        },
      ],
      [{ productId: 'p1', warehouseId: 'w2', minQuantity: 10, maxQuantity: 30, isActive: true }],
    );

    const [advice] = await service.getReplenishmentAdvice('tenant-1');

    expect(advice).toMatchObject({
      productId: 'p1',
      warehouseId: 'w1',
      need: 40,
      action: 'transfer+buy',
      buyQuantity: 16,
    });
    expect(advice.transfers).toEqual([
      expect.objectContaining({ fromWarehouseId: 'w2', quantity: 15, protectedQuantity: 10 }),
      expect.objectContaining({ fromWarehouseId: 'w3', quantity: 9, protectedQuantity: 5 }),
    ]);
  });

  it('recommends purchase only when no warehouse has protected surplus', async () => {
    const { service } = serviceWith([
      {
        productId: 'p1',
        warehouseId: 'w1',
        quantity: 2,
        committedQuantity: 0,
        product: {},
        warehouse: { name: 'Central' },
      },
      {
        productId: 'p1',
        warehouseId: 'w2',
        quantity: 8,
        committedQuantity: 0,
        product: { reorderPoint: 10, minStock: 5 },
        warehouse: { name: 'Norte' },
      },
    ]);

    const [advice] = await service.getReplenishmentAdvice('tenant-1');

    expect(advice.action).toBe('buy');
    expect(advice.transfers).toEqual([]);
    expect(advice.buyQuantity).toBe(40);
  });
});
