import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import { ProductSupplier } from '../domain/product-supplier.entity';
import {
  CreateProductSupplierData,
  ProductSupplierRepository,
  UpdateProductSupplierData,
} from '../domain/product-supplier.repository.interface';

const include = {
  partner: { select: { id: true, legalName: true, commercialName: true } },
} satisfies Prisma.ProductSupplierInclude;

type ProductSupplierRecord = Prisma.ProductSupplierGetPayload<{ include: typeof include }>;

@Injectable()
export class PrismaProductSupplierRepository implements ProductSupplierRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByProduct(tenantId: string, productId: string): Promise<ProductSupplier[]> {
    await this.assertProduct(tenantId, productId);
    const rows = await this.prisma.productSupplier.findMany({
      where: { productId },
      include,
      orderBy: [{ isPrimary: 'desc' }, { priority: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => this.toEntity(row));
  }

  async findOne(
    tenantId: string,
    productId: string,
    supplierId: string,
  ): Promise<ProductSupplier | null> {
    await this.assertProduct(tenantId, productId);
    const row = await this.prisma.productSupplier.findUnique({
      where: { productId_partnerId: { productId, partnerId: supplierId } },
      include,
    });
    return row ? this.toEntity(row) : null;
  }

  async upsert(
    tenantId: string,
    productId: string,
    data: CreateProductSupplierData,
  ): Promise<ProductSupplier> {
    await this.assertProduct(tenantId, productId);
    await this.assertSupplier(tenantId, data.supplierId);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.productSupplier.findUnique({
        where: { productId_partnerId: { productId, partnerId: data.supplierId } },
      });
      if (existing) {
        await tx.productSupplier.update({
          where: { id: existing.id },
          data: this.buildUpdateData(data),
        });
      } else {
        await tx.productSupplier.create({
          data: {
            productId,
            partnerId: data.supplierId,
            supplierSku: data.supplierSku ?? null,
            unitCost: data.unitCost ?? null,
            lastCost: data.lastCost ?? null,
            leadTimeDays: data.leadTimeDays ?? null,
            priority: data.priority ?? 1,
            isActive: data.isActive ?? true,
            isPrimary: data.isPrimary ?? false,
          },
        });
      }
      if (data.isPrimary) await this.applyPrimary(tx, productId, data.supplierId);
      return this.toEntity(await this.getRow(tx, productId, data.supplierId));
    });
  }

  async update(
    tenantId: string,
    productId: string,
    supplierId: string,
    data: UpdateProductSupplierData,
  ): Promise<ProductSupplier> {
    await this.assertProduct(tenantId, productId);
    const existing = await this.prisma.productSupplier.findUnique({
      where: { productId_partnerId: { productId, partnerId: supplierId } },
    });
    if (!existing) throw new NotFoundException('Product supplier not found');

    return this.prisma.$transaction(async (tx) => {
      await tx.productSupplier.update({
        where: { id: existing.id },
        data: this.buildUpdateData(data),
      });
      if (data.isPrimary === true) {
        await this.applyPrimary(tx, productId, supplierId);
      } else if (data.isPrimary === false && existing.isPrimary) {
        await tx.product.update({ where: { id: productId }, data: { primarySupplierId: null } });
      }
      return this.toEntity(await this.getRow(tx, productId, supplierId));
    });
  }

  async setPrimary(tenantId: string, productId: string, supplierId: string): Promise<void> {
    await this.assertProduct(tenantId, productId);
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.productSupplier.findUnique({
        where: { productId_partnerId: { productId, partnerId: supplierId } },
      });
      if (!row) throw new NotFoundException('Product supplier not found');
      await this.applyPrimary(tx, productId, supplierId);
    });
  }

  async remove(tenantId: string, productId: string, supplierId: string): Promise<void> {
    await this.assertProduct(tenantId, productId);
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.productSupplier.findUnique({
        where: { productId_partnerId: { productId, partnerId: supplierId } },
      });
      if (!row) throw new NotFoundException('Product supplier not found');
      await tx.productSupplier.delete({ where: { id: row.id } });
      if (row.isPrimary) {
        await tx.product.update({ where: { id: productId }, data: { primarySupplierId: null } });
      }
    });
  }

  private buildUpdateData(
    data: CreateProductSupplierData | UpdateProductSupplierData,
  ): Prisma.ProductSupplierUncheckedUpdateInput {
    const payload: Prisma.ProductSupplierUncheckedUpdateInput = {};
    if (data.supplierSku !== undefined) payload.supplierSku = data.supplierSku;
    if (data.unitCost !== undefined) payload.unitCost = data.unitCost;
    if (data.lastCost !== undefined) payload.lastCost = data.lastCost;
    if (data.leadTimeDays !== undefined) payload.leadTimeDays = data.leadTimeDays;
    if (data.isActive !== undefined) payload.isActive = data.isActive;
    if (data.priority !== undefined) payload.priority = data.priority;
    if ('isPrimary' in data && data.isPrimary !== undefined) payload.isPrimary = data.isPrimary;
    return payload;
  }

  private async applyPrimary(
    tx: Prisma.TransactionClient,
    productId: string,
    supplierId: string,
  ): Promise<void> {
    await tx.productSupplier.updateMany({
      where: { productId, isPrimary: true, partnerId: { not: supplierId } },
      data: { isPrimary: false },
    });
    await tx.productSupplier.update({
      where: { productId_partnerId: { productId, partnerId: supplierId } },
      data: { isPrimary: true },
    });
    await tx.product.update({ where: { id: productId }, data: { primarySupplierId: supplierId } });
  }

  private async getRow(
    tx: Prisma.TransactionClient,
    productId: string,
    supplierId: string,
  ): Promise<ProductSupplierRecord> {
    const row = await tx.productSupplier.findUnique({
      where: { productId_partnerId: { productId, partnerId: supplierId } },
      include,
    });
    if (!row) throw new NotFoundException('Product supplier not found');
    return row;
  }

  private async assertProduct(tenantId: string, productId: string): Promise<void> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const product = await this.prisma.product.findFirst({
      where: { id: productId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('Product not found');
  }

  private async assertSupplier(tenantId: string, supplierId: string): Promise<void> {
    const supplier = await this.prisma.partner.findFirst({
      where: {
        id: supplierId,
        tenantId,
        deletedAt: null,
        status: 'ACTIVE',
        roles: { some: { role: 'SUPPLIER' as any } },
      },
      select: { id: true },
    });
    if (!supplier)
      throw new BadRequestException('Supplier must be an active partner with SUPPLIER role');
  }

  private toEntity(row: ProductSupplierRecord): ProductSupplier {
    return {
      id: row.id,
      productId: row.productId,
      supplierId: row.partnerId,
      supplierSku: row.supplierSku,
      unitCost: this.toNumber(row.unitCost),
      lastCost: this.toNumber(row.lastCost),
      leadTimeDays: row.leadTimeDays,
      isPrimary: row.isPrimary,
      isActive: row.isActive,
      priority: row.priority,
      createdAt: row.createdAt,
      supplierName: row.partner?.commercialName || row.partner?.legalName,
    };
  }

  private toNumber(value: Prisma.Decimal | number | null): number | null {
    return value === null ? null : Number(value);
  }
}
