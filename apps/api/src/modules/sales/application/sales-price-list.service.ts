import { BadRequestException, Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

export interface ResolvedSalesPrice {
  unitPrice: number;
  unitPriceSnapshot: number;
  priceListId: string;
  priceCurrency: string;
  exchangeRate: number;
  rateSource: 'SAME_CURRENCY' | 'PROVIDED_RATE';
}

@Injectable()
export class SalesPriceListService {
  constructor(private readonly prisma: PrismaService) {}

  async resolvePrice(input: {
    tenantId: string;
    productId: string;
    quantity: number;
    priceListId?: string;
    branchId?: string;
    currency?: string;
    exchangeRate?: number;
    date?: Date;
    segment?: string;
  }): Promise<ResolvedSalesPrice | null> {
    const date = input.date ?? new Date();
    const currency = input.currency?.toUpperCase();
    const list = await this.prisma.salesPriceList.findFirst({
      where: {
        tenantId: input.tenantId,
        isActive: true,
        ...(input.priceListId ? { id: input.priceListId } : { isDefault: true }),
        ...(input.branchId ? { OR: [{ branchId: input.branchId }, { branchId: null }] } : {}),
        AND: [
          { OR: [{ validFrom: null }, { validFrom: { lte: date } }] },
          { OR: [{ validTo: null }, { validTo: { gte: date } }] },
          ...(input.segment
            ? [{ OR: [{ segment: null }, { segment: input.segment }] }]
            : [{ segment: null }]),
        ],
      },
      orderBy: [{ priority: 'desc' }, { branchId: 'desc' }, { createdAt: 'desc' }],
    });
    if (!list) return null;

    const item = await this.prisma.salesPriceListItem.findFirst({
      where: {
        tenantId: input.tenantId,
        priceListId: list.id,
        productId: input.productId,
        AND: [
          { OR: [{ minQuantity: { equals: null } }, { minQuantity: { lte: input.quantity } }] },
          { OR: [{ validFrom: null }, { validFrom: { lte: date } }] },
          { OR: [{ validTo: null }, { validTo: { gte: date } }] },
        ],
      },
      orderBy: { minQuantity: 'desc' },
    });
    if (!item) return null;

    const priceCurrency = list.currency.toUpperCase();
    if (!currency || currency === priceCurrency) {
      const price = Number(item.price);
      return {
        unitPrice: price,
        unitPriceSnapshot: price,
        priceListId: list.id,
        priceCurrency,
        exchangeRate: 1,
        rateSource: 'SAME_CURRENCY',
      };
    }
    if (!input.exchangeRate || !Number.isFinite(input.exchangeRate) || input.exchangeRate <= 0) {
      throw new BadRequestException(
        'A positive sale exchange rate is required for cross-currency price lists',
      );
    }
    const price = Number(item.price);
    return {
      unitPrice: Math.round(price * input.exchangeRate * 100) / 100,
      unitPriceSnapshot: price,
      priceListId: list.id,
      priceCurrency,
      exchangeRate: input.exchangeRate,
      rateSource: 'PROVIDED_RATE',
    };
  }
}
