import { SupplierProductPriceService } from '../../../src/modules/purchasing/application/supplier-product-price.service';

describe('SupplierProductPriceService', () => {
  const prisma: any = {
    product: { findFirst: jest.fn() },
    supplierProductPrice: { findMany: jest.fn(), upsert: jest.fn() },
  };
  const service = new SupplierProductPriceService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('suggests the valid supplier price instead of the product cost', async () => {
    prisma.product.findFirst.mockResolvedValue({ costPrice: 20 });
    prisma.supplierProductPrice.findMany.mockResolvedValue([
      {
        unitCost: 10,
        validFrom: new Date('2026-01-01T00:00:00.000Z'),
        validTo: null,
        isActive: true,
      },
    ]);
    await expect(service.suggest('t1', 'p1')).resolves.toBe(10);
  });

  it('registers manual prices with MANUAL source', async () => {
    prisma.supplierProductPrice.upsert.mockResolvedValue({ id: 'sp1' });
    await service.upsert('t1', 'u1', {
      supplierId: 's1',
      productId: 'p1',
      currency: 'USD',
      unitCost: 12,
    });
    expect(prisma.supplierProductPrice.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ source: 'MANUAL', createdBy: 'u1' }),
      }),
    );
  });
});
