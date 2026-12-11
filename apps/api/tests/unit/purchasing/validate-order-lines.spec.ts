import { PrismaPurchasingRepository } from '../../../src/modules/purchasing/infrastructure/prisma-purchasing.repository';

const tenantId = 't1';
const vendorId = 'c7619b42-c607-4bfd-8de7-c2045aa5f61a';
const productId = 'a7619b42-c607-4bfd-8de7-c2045aa5f61a';
const warehouseId = 'b7619b42-c607-4bfd-8de7-c2045aa5f61a';

function harness() {
  const productFindFirst = jest.fn(async () => ({
    id: productId,
    primarySupplierId: vendorId,
    baseUnit: 'unidad',
  }));
  const warehouseFindFirst = jest.fn(async () => ({ id: warehouseId }));
  const supplierFindFirst = jest.fn(async () => ({ id: 'supplier-link-1' }));
  const prisma = {
    product: { findFirst: productFindFirst },
    warehouse: { findFirst: warehouseFindFirst },
    productSupplier: { findFirst: supplierFindFirst },
  };
  const inventory = { adjustStockInTransaction: jest.fn() };
  return {
    repo: new PrismaPurchasingRepository(prisma as any, inventory as any),
    productFindFirst,
    warehouseFindFirst,
    supplierFindFirst,
  };
}

describe('PurchasingRepository.validateOrderLines', () => {
  const line = {
    productId,
    warehouseId,
    quantity: 2,
    unitOfMeasure: 'unidad',
    conversionFactor: 1,
  };

  it('accepts a valid line scoped to the active tenant and supplied by the vendor', async () => {
    const h = harness();
    h.productFindFirst.mockResolvedValueOnce({
      id: productId,
      primarySupplierId: vendorId,
      baseUnit: 'metro',
    } as any);

    await expect(
      h.repo.validateOrderLines(tenantId, vendorId, [
        { ...line, unitOfMeasure: 'metro', quantity: 1.1234 },
      ]),
    ).resolves.toBeUndefined();
    expect(h.productFindFirst).toHaveBeenCalledWith({
      where: { id: productId, tenantId, isActive: true, deletedAt: null },
      select: { id: true, primarySupplierId: true, baseUnit: true },
    });
    expect(h.warehouseFindFirst).toHaveBeenCalledWith({
      where: { id: warehouseId, tenantId, isActive: true },
      select: { id: true },
    });
    expect(h.supplierFindFirst).toHaveBeenCalledWith({
      where: { productId, partnerId: vendorId, isActive: true },
      select: { id: true },
    });
  });

  it.each([
    ['zero', 0],
    ['negative', -1],
    ['five decimals', 1.00001],
    ['not a number', Number.NaN],
  ])('rejects %s quantity before any resource lookup', async (_label, quantity) => {
    const h = harness();

    await expect(
      h.repo.validateOrderLines(tenantId, vendorId, [{ ...line, quantity }]),
    ).rejects.toThrow('four decimals');
    expect(h.productFindFirst).not.toHaveBeenCalled();
    expect(h.warehouseFindFirst).not.toHaveBeenCalled();
    expect(h.supplierFindFirst).not.toHaveBeenCalled();
  });

  it('rejects fractional quantities for products measured in whole units', async () => {
    const h = harness();

    await expect(
      h.repo.validateOrderLines(tenantId, vendorId, [{ ...line, quantity: 1.5 }]),
    ).rejects.toThrow('whole units');
    expect(h.productFindFirst).toHaveBeenCalledTimes(1);
  });

  it('accepts fractional quantities for products measured in meters', async () => {
    const h = harness();
    h.productFindFirst.mockResolvedValueOnce({
      id: productId,
      primarySupplierId: vendorId,
      baseUnit: 'metro',
    } as any);

    await expect(
      h.repo.validateOrderLines(tenantId, vendorId, [
        { ...line, unitOfMeasure: 'metro', quantity: 1.5 },
      ]),
    ).resolves.toBeUndefined();
  });

  it.each(['product', 'warehouse'])('rejects a %s outside the active tenant', async (resource) => {
    const h = harness();
    if (resource === 'product') h.productFindFirst.mockResolvedValueOnce(null as any);
    else h.warehouseFindFirst.mockResolvedValueOnce(null as any);

    await expect(h.repo.validateOrderLines(tenantId, vendorId, [line])).rejects.toThrow(
      'effective tenant',
    );
  });

  it('rejects duplicate product and warehouse lines', async () => {
    const h = harness();

    await expect(h.repo.validateOrderLines(tenantId, vendorId, [line, line])).rejects.toThrow(
      'Duplicate product and warehouse lines',
    );
    expect(h.productFindFirst).toHaveBeenCalledTimes(1);
  });

  it('rejects a product not supplied by the selected vendor', async () => {
    const h = harness();
    h.supplierFindFirst.mockResolvedValueOnce(null as any);
    h.productFindFirst.mockResolvedValueOnce({
      id: productId,
      primarySupplierId: 'another-vendor',
    } as any);

    await expect(h.repo.validateOrderLines(tenantId, vendorId, [line])).rejects.toThrow(
      'not supplied by the selected vendor',
    );
  });

  it('accepts a legacy product whose primary supplier is the selected vendor', async () => {
    const h = harness();
    h.supplierFindFirst.mockResolvedValueOnce(null as any);

    await expect(h.repo.validateOrderLines(tenantId, vendorId, [line])).resolves.toBeUndefined();
  });

  it('rejects an empty line list', async () => {
    const h = harness();

    await expect(h.repo.validateOrderLines(tenantId, vendorId, [])).rejects.toThrow(
      'Order lines are required',
    );
  });
});
