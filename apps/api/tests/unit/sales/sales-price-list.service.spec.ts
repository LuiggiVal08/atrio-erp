import { BadRequestException } from '@nestjs/common';

import { SalesPriceListService } from '../../../src/modules/sales/application/sales-price-list.service';

describe('SalesPriceListService', () => {
  const prisma: any = {
    salesPriceList: { findFirst: jest.fn() },
    salesPriceListItem: { findFirst: jest.fn() },
  };

  beforeEach(() => jest.clearAllMocks());

  it('uses the list currency and applies the supplied sale rate with a snapshot', async () => {
    prisma.salesPriceList.findFirst.mockResolvedValue({
      id: 'list-1',
      currency: 'USD',
      isActive: true,
      validFrom: null,
      validTo: null,
    });
    prisma.salesPriceListItem.findFirst.mockResolvedValue({ price: 10, minQuantity: null });
    const service = new SalesPriceListService(prisma);

    await expect(
      service.resolvePrice({
        tenantId: 'tenant-1',
        productId: 'product-1',
        quantity: 2,
        currency: 'VES',
        exchangeRate: 40,
      }),
    ).resolves.toMatchObject({
      unitPrice: 400,
      priceListId: 'list-1',
      priceCurrency: 'USD',
      exchangeRate: 40,
      rateSource: 'PROVIDED_RATE',
    });
  });

  it('rejects a cross-currency list without a sale rate', async () => {
    prisma.salesPriceList.findFirst.mockResolvedValue({
      id: 'list-1',
      currency: 'USD',
      isActive: true,
      validFrom: null,
      validTo: null,
    });
    prisma.salesPriceListItem.findFirst.mockResolvedValue({ price: 10, minQuantity: null });
    const service = new SalesPriceListService(prisma);

    await expect(
      service.resolvePrice({
        tenantId: 'tenant-1',
        productId: 'product-1',
        quantity: 1,
        currency: 'VES',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
