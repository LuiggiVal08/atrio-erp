import { BadRequestException, NotFoundException } from '@nestjs/common';

import { PriceListService } from '../../../src/modules/purchasing/application/price-list.service';

describe('PriceListService', () => {
  const repo: any = {
    create: jest.fn(),
    findAll: jest.fn(),
    findById: jest.fn(),
    findActiveForVendor: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    addItem: jest.fn(),
    updateItem: jest.fn(),
    removeItem: jest.fn(),
    findItems: jest.fn(),
    findRevisions: jest.fn(),
    resolvePrices: jest.fn(),
  };
  const prisma: any = {
    partner: { findFirst: jest.fn() },
    tenant: { findUnique: jest.fn() },
    product: { count: jest.fn() },
  };
  const service = new PriceListService(repo, prisma);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.partner.findFirst.mockResolvedValue({ id: 'v1' });
    prisma.product.count.mockResolvedValue(1);
    repo.findById.mockResolvedValue({
      id: 'list-1',
      vendorId: 'v1',
      currency: 'USD',
      validFrom: null,
      validTo: null,
      isActive: true,
      revisionId: 'rev-1',
      revisionNumber: 1,
    });
  });

  it('creates a list and its first revision in the repository transaction', async () => {
    repo.create.mockResolvedValue({
      id: 'list-1',
      vendorId: 'v1',
      currency: 'USD',
      isActive: true,
    });

    await service.create('tenant-1', { name: 'Anual', vendorId: 'v1', currency: 'usd' }, 'user-1');

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        vendorId: 'v1',
        currency: 'USD',
        isActive: true,
        createdById: 'user-1',
      }),
    );
    expect(repo.updateItem).not.toHaveBeenCalled();
  });

  it('rejects a vendor from another tenant', async () => {
    prisma.partner.findFirst.mockResolvedValue(null);

    await expect(
      service.create('tenant-1', {
        name: 'Anual',
        vendorId: 'other-vendor',
        currency: 'USD',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an inverted validity range', async () => {
    await expect(
      service.create('tenant-1', {
        name: 'Anual',
        vendorId: 'v1',
        currency: 'USD',
        validFrom: '2026-02-01',
        validTo: '2026-01-01',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('uses the tenant reference currency when resolving an active list', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ referenceCurrency: 'VES', baseCurrency: 'USD' });
    repo.findActiveForVendor.mockResolvedValue(null);

    await service.findActive('tenant-1', 'v1');

    expect(repo.findActiveForVendor).toHaveBeenCalledWith(
      'tenant-1',
      'v1',
      'VES',
      expect.any(Date),
    );
  });

  it('resolves supplier prices with tenant-scoped products and the active revision', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ referenceCurrency: 'USD', baseCurrency: 'VES' });
    repo.resolvePrices.mockResolvedValue([]);

    await service.resolvePrices('tenant-1', 'v1', ['p1']);

    expect(prisma.product.count).toHaveBeenCalledWith({
      where: { id: { in: ['p1'] }, tenantId: 'tenant-1' },
    });
    expect(repo.resolvePrices).toHaveBeenCalledWith(
      'tenant-1',
      'v1',
      ['p1'],
      'USD',
      expect.any(Date),
    );
  });

  it('rejects changes to immutable price list identity fields', async () => {
    await expect(
      service.update('tenant-1', 'list-1', {
        name: 'Otro nombre',
        vendorId: 'v2',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates a new revision when validity fields change', async () => {
    repo.update.mockResolvedValue({
      id: 'list-1',
      revisionId: 'rev-2',
      revisionNumber: 2,
      isActive: true,
    });

    await service.update('tenant-1', 'list-1', { currency: 'ves', isActive: true }, 'user-1');

    expect(repo.update).toHaveBeenCalledWith(
      'tenant-1',
      'list-1',
      expect.objectContaining({
        currency: 'VES',
        isActive: true,
        createdById: 'user-1',
      }),
    );
  });

  it('derives the base unit cost when adding an item', async () => {
    repo.addItem.mockResolvedValue({ id: 'item-1' });

    await service.addItem(
      'tenant-1',
      'list-1',
      {
        productId: 'p1',
        unitPrice: 120,
        purchaseUnit: 'Caja',
        conversionFactor: 12,
        minQuantity: 2,
      },
      'user-1',
    );

    expect(repo.addItem).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({
        priceListId: 'list-1',
        productId: 'p1',
        unitPrice: 120,
        purchaseUnit: 'Caja',
        conversionFactor: 12,
        minQuantity: 2,
        baseUnitCost: 10,
        createdById: 'user-1',
      }),
    );
  });

  it('rejects a non-positive conversion factor when adding an item', async () => {
    await expect(
      service.addItem('tenant-1', 'list-1', {
        productId: 'p1',
        unitPrice: 120,
        purchaseUnit: 'Caja',
        conversionFactor: 0,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('derives the base unit cost and scopes item updates to the price list', async () => {
    repo.updateItem.mockResolvedValue({ id: 'item-2' });

    await service.updateItem(
      'tenant-1',
      'list-1',
      'item-1',
      {
        unitPrice: 60,
        purchaseUnit: 'Paquete',
        conversionFactor: 6,
        minQuantity: 1,
      },
      'user-1',
    );

    expect(repo.updateItem).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({
        priceListId: 'list-1',
        itemId: 'item-1',
        unitPrice: 60,
        purchaseUnit: 'Paquete',
        conversionFactor: 6,
        minQuantity: 1,
        baseUnitCost: 10,
        createdById: 'user-1',
      }),
    );
  });

  it('scopes item removal to the price list', async () => {
    await service.removeItem('tenant-1', 'list-1', 'item-1', 'user-1');

    expect(repo.removeItem).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({
        priceListId: 'list-1',
        itemId: 'item-1',
        createdById: 'user-1',
      }),
    );
  });

  it('returns a not found error when a list does not exist', async () => {
    repo.findById.mockResolvedValue(null);

    await expect(service.findItems('tenant-1', 'missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('delegates revision history reads', async () => {
    repo.findRevisions.mockResolvedValue([{ id: 'rev-1' }]);

    await expect(service.findRevisions('tenant-1', 'list-1')).resolves.toEqual([{ id: 'rev-1' }]);
    expect(repo.findRevisions).toHaveBeenCalledWith('tenant-1', 'list-1');
  });
});
