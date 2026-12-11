import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import { PriceListRepository } from '../domain/price-list.repository.interface';
import { toBaseUnitCost } from '../domain/unit-cost';

interface PriceListInput {
  name: string;
  currency: string;
  vendorId: string;
  validFrom?: string;
  validTo?: string;
  isActive?: boolean;
}

interface PriceListUpdateInput {
  name?: string;
  currency?: string;
  vendorId?: string;
  validFrom?: string | null;
  validTo?: string | null;
  isActive?: boolean;
}

interface PriceListItemInput {
  productId?: string;
  unitPrice: number;
  purchaseUnit: string;
  conversionFactor: number;
  minQuantity?: number | null;
}

@Injectable()
export class PriceListService {
  constructor(
    @Inject('PriceListRepository') private readonly repo: PriceListRepository,
    private readonly prisma: PrismaService,
  ) {}

  private async assertVendor(tenantId: string, vendorId: string): Promise<void> {
    const vendor = await this.prisma.partner.findFirst({
      where: { id: vendorId, tenantId },
      select: { id: true },
    });
    if (!vendor) throw new BadRequestException('Vendor must belong to the effective tenant');
  }

  private async assertProducts(tenantId: string, productIds: string[]): Promise<void> {
    const uniqueIds = [...new Set(productIds)];
    if (!uniqueIds.length) return;
    const count = await this.prisma.product.count({ where: { id: { in: uniqueIds }, tenantId } });
    if (count !== uniqueIds.length) {
      throw new BadRequestException('Products must belong to the effective tenant');
    }
  }

  private assertValidRange(validFrom?: Date | null, validTo?: Date | null): void {
    if (validFrom && Number.isNaN(validFrom.getTime())) {
      throw new BadRequestException('Invalid validFrom date');
    }
    if (validTo && Number.isNaN(validTo.getTime())) {
      throw new BadRequestException('Invalid validTo date');
    }
    if (validFrom && validTo && validFrom.getTime() > validTo.getTime()) {
      throw new BadRequestException('validTo must be after validFrom');
    }
  }

  private parseDate(value?: string | null): Date | null | undefined {
    if (value === undefined) return undefined;
    if (value === null) return null;
    return new Date(value);
  }

  private resolveUpdateDate(value: Date | null | undefined, fallback: Date | null): Date | null {
    if (value === undefined) return fallback;
    return value;
  }

  private async resolveCurrency(tenantId: string, currency?: string): Promise<string> {
    if (currency) return currency.toUpperCase();
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { referenceCurrency: true, baseCurrency: true },
    });
    return tenant?.referenceCurrency ?? tenant?.baseCurrency ?? 'USD';
  }

  private assertItemInput(data: PriceListItemInput): number {
    if (!data.purchaseUnit?.trim()) {
      throw new BadRequestException('purchaseUnit is required');
    }
    if (!Number.isFinite(data.unitPrice) || data.unitPrice < 0) {
      throw new BadRequestException('unitPrice must be a non-negative number');
    }
    if (data.minQuantity !== undefined && data.minQuantity !== null && data.minQuantity < 0) {
      throw new BadRequestException('minQuantity cannot be negative');
    }
    return toBaseUnitCost(data.unitPrice, data.conversionFactor);
  }

  async create(tenantId: string, data: PriceListInput, createdById?: string) {
    await this.assertVendor(tenantId, data.vendorId);
    const validFrom = this.parseDate(data.validFrom);
    const validTo = this.parseDate(data.validTo);
    this.assertValidRange(validFrom, validTo);
    return this.repo.create({
      tenantId,
      name: data.name.trim(),
      currency: data.currency.toUpperCase(),
      vendorId: data.vendorId,
      validFrom: validFrom ?? undefined,
      validTo: validTo ?? undefined,
      isActive: data.isActive ?? true,
      createdById,
    });
  }

  async findAll(
    tenantId: string,
    filters?: { vendorId?: string; activeOnly?: boolean; date?: string; withItems?: boolean },
  ) {
    return this.repo.findAll(tenantId, {
      vendorId: filters?.vendorId,
      activeOnly: filters?.activeOnly,
      date: filters?.date ? new Date(filters.date) : undefined,
      withItems: filters?.withItems,
    });
  }

  async findById(tenantId: string, id: string) {
    const list = await this.repo.findById(tenantId, id);
    if (!list) throw new NotFoundException('Price list not found');
    return list;
  }

  async findActive(tenantId: string, vendorId: string, currency?: string, date?: string) {
    await this.assertVendor(tenantId, vendorId);
    return this.repo.findActiveForVendor(
      tenantId,
      vendorId,
      await this.resolveCurrency(tenantId, currency),
      date ? new Date(date) : new Date(),
    );
  }

  async resolvePrices(
    tenantId: string,
    vendorId: string,
    productIds: string[],
    currency?: string,
    date?: string,
  ) {
    await this.assertVendor(tenantId, vendorId);
    await this.assertProducts(tenantId, productIds);
    return this.repo.resolvePrices(
      tenantId,
      vendorId,
      productIds,
      await this.resolveCurrency(tenantId, currency),
      date ? new Date(date) : new Date(),
    );
  }

  async update(tenantId: string, id: string, data: PriceListUpdateInput, createdById?: string) {
    const existing = await this.findById(tenantId, id);
    if (data.name !== undefined && data.name.trim() !== existing.name) {
      throw new BadRequestException('Price list name is immutable');
    }
    if (data.vendorId !== undefined && data.vendorId !== existing.vendorId) {
      throw new BadRequestException('Price list vendor is immutable');
    }
    const validFrom = this.resolveUpdateDate(this.parseDate(data.validFrom), existing.validFrom);
    const validTo = this.resolveUpdateDate(this.parseDate(data.validTo), existing.validTo);
    this.assertValidRange(validFrom, validTo);
    return this.repo.update(tenantId, id, {
      ...(data.currency !== undefined ? { currency: data.currency.toUpperCase() } : {}),
      ...(data.validFrom !== undefined ? { validFrom } : {}),
      ...(data.validTo !== undefined ? { validTo } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      createdById,
    });
  }

  async delete(tenantId: string, id: string, createdById?: string) {
    await this.findById(tenantId, id);
    await this.repo.delete(tenantId, id, createdById);
  }

  async addItem(tenantId: string, id: string, data: PriceListItemInput, createdById?: string) {
    await this.findById(tenantId, id);
    if (!data.productId) throw new BadRequestException('productId is required');
    await this.assertProducts(tenantId, [data.productId]);
    const baseUnitCost = this.assertItemInput(data);
    return this.repo.addItem(tenantId, {
      priceListId: id,
      productId: data.productId,
      unitPrice: data.unitPrice,
      purchaseUnit: data.purchaseUnit.trim(),
      conversionFactor: data.conversionFactor,
      minQuantity: data.minQuantity ?? null,
      baseUnitCost,
      createdById,
    });
  }

  async updateItem(
    tenantId: string,
    id: string,
    itemId: string,
    data: PriceListItemInput,
    createdById?: string,
  ) {
    await this.findById(tenantId, id);
    const baseUnitCost = this.assertItemInput(data);
    return this.repo.updateItem(tenantId, {
      priceListId: id,
      itemId,
      unitPrice: data.unitPrice,
      purchaseUnit: data.purchaseUnit.trim(),
      conversionFactor: data.conversionFactor,
      minQuantity: data.minQuantity ?? null,
      baseUnitCost,
      createdById,
    });
  }

  async removeItem(tenantId: string, id: string, itemId: string, createdById?: string) {
    await this.findById(tenantId, id);
    await this.repo.removeItem(tenantId, { priceListId: id, itemId, createdById });
  }

  async findItems(tenantId: string, id: string) {
    await this.findById(tenantId, id);
    return this.repo.findItems(tenantId, id);
  }

  async findRevisions(tenantId: string, id: string) {
    await this.findById(tenantId, id);
    return this.repo.findRevisions(tenantId, id);
  }
}
