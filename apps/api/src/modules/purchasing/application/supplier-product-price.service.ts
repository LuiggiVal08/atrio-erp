import { BadRequestException, Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import { resolveSuggestedSupplierPrice } from '../domain/supplier-product-price';

export interface UpsertSupplierProductPriceInput {
  supplierId: string;
  productId: string;
  currency: string;
  unitCost: number;
  minQuantity?: number | null;
  validFrom?: string;
  validTo?: string | null;
  isActive?: boolean;
}

@Injectable()
export class SupplierProductPriceService {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(tenantId: string, userId: string, input: UpsertSupplierProductPriceInput) {
    if (!Number.isFinite(input.unitCost) || input.unitCost < 0) {
      throw new BadRequestException('unitCost must be a non-negative number');
    }
    const validFrom = input.validFrom ? new Date(input.validFrom) : new Date();
    const validTo = input.validTo ? new Date(input.validTo) : null;
    if (Number.isNaN(validFrom.getTime()) || (validTo && Number.isNaN(validTo.getTime()))) {
      throw new BadRequestException('Invalid supplier price validity range');
    }
    return this.prisma.supplierProductPrice.upsert({
      where: {
        tenantId_supplierId_productId_currency: {
          tenantId,
          supplierId: input.supplierId,
          productId: input.productId,
          currency: input.currency,
        },
      },
      create: {
        tenantId,
        supplierId: input.supplierId,
        productId: input.productId,
        currency: input.currency,
        unitCost: input.unitCost,
        minQuantity: input.minQuantity ?? null,
        validFrom,
        validTo,
        source: 'MANUAL',
        createdBy: userId,
        isActive: input.isActive ?? true,
      },
      update: {
        unitCost: input.unitCost,
        minQuantity: input.minQuantity ?? null,
        validFrom,
        validTo,
        isActive: input.isActive ?? true,
      },
    });
  }

  async findByProduct(tenantId: string, productId: string) {
    return this.prisma.supplierProductPrice.findMany({
      where: { tenantId, productId },
      orderBy: [{ supplierId: 'asc' }, { validFrom: 'desc' }],
    });
  }

  async suggest(tenantId: string, productId: string, supplierId?: string) {
    const [product, records] = await Promise.all([
      this.prisma.product.findFirst({
        where: { id: productId, tenantId },
        select: { costPrice: true },
      }),
      this.prisma.supplierProductPrice.findMany({
        where: { tenantId, productId, ...(supplierId ? { supplierId } : {}) },
      }),
    ]);
    if (!product) throw new BadRequestException('Product not found');
    return resolveSuggestedSupplierPrice(
      records.map((record) => ({
        unitCost: Number(record.unitCost),
        validFrom: record.validFrom,
        validTo: record.validTo,
        isActive: record.isActive,
      })),
      Number(product.costPrice ?? 0),
    );
  }
}
