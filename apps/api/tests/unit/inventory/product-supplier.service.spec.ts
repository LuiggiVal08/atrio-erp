import { BadRequestException } from '@nestjs/common';

import { ProductSupplierService } from '../../../src/modules/inventory/application/product-supplier.service';
import type { ProductSupplierRepository } from '../../../src/modules/inventory/domain/product-supplier.repository.interface';

describe('ProductSupplierService', () => {
  const repository = {
    findByProduct: jest.fn(),
    findOne: jest.fn(),
    upsert: jest.fn(),
    update: jest.fn(),
    setPrimary: jest.fn(),
    remove: jest.fn(),
  } as unknown as jest.Mocked<ProductSupplierRepository>;
  const service = new ProductSupplierService(repository);

  beforeEach(() => jest.clearAllMocks());

  it('persists commercial terms when associating a supplier', async () => {
    const data = {
      supplierId: 'sup-1',
      supplierSku: 'REF-1',
      unitCost: 10,
      lastCost: 11,
      leadTimeDays: 3,
      isPrimary: true,
    };
    repository.upsert.mockResolvedValue({ id: 'link-1', productId: 'p-1', ...data } as any);

    await service.create('tenant-1', 'p-1', data);

    expect(repository.upsert).toHaveBeenCalledWith('tenant-1', 'p-1', data);
  });

  it('rejects an inactive primary supplier', async () => {
    await expect(
      service.create('tenant-1', 'p-1', { supplierId: 'sup-1', isPrimary: true, isActive: false }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.upsert).not.toHaveBeenCalled();
  });

  it('delegates primary changes and removals', async () => {
    await service.setPrimary('tenant-1', 'p-1', 'sup-2');
    await service.remove('tenant-1', 'p-1', 'sup-3');
    expect(repository.setPrimary).toHaveBeenCalledWith('tenant-1', 'p-1', 'sup-2');
    expect(repository.remove).toHaveBeenCalledWith('tenant-1', 'p-1', 'sup-3');
  });
});
