import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '@/infrastructure/database/prisma.service';
import { resolveStockMovementReason } from '@/modules/inventory/domain/stock-movement-reason';

import {
  ProductionEntry,
  ProductionEntryData,
  ProductionEntryKind,
} from '../domain/production-entry.entity';
import { ProductionRepository } from '../domain/production.repository.interface';

type ProductionEntryRecord = Prisma.ProductionEntryGetPayload<{ include: { lines: true } }>;

@Injectable()
export class PrismaProductionRepository implements ProductionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(entry: ProductionEntryData): Promise<ProductionEntryData> {
    const expectedBehaviors =
      entry.kind === ProductionEntryKind.OUTPUT
        ? ['ELABORATED']
        : entry.kind === ProductionEntryKind.SHRINKAGE
          ? ['INPUT', 'RESALE', 'ELABORATED']
          : ['INPUT'];
    const [warehouse, products] = await Promise.all([
      this.prisma.warehouse.findFirst({
        where: { id: entry.warehouseId, tenantId: entry.tenantId, isActive: true },
        select: { id: true },
      }),
      this.prisma.product.findMany({
        where: {
          tenantId: entry.tenantId,
          id: { in: entry.lines.map((line) => line.productId) },
          deletedAt: null,
          isActive: true,
        },
        select: { id: true, inventoryBehavior: true, isService: true, costPrice: true },
      }),
    ]);
    if (!warehouse) throw new NotFoundException('Active warehouse not found');
    if (products.length !== entry.lines.length)
      throw new NotFoundException('Active product not found');
    for (const product of products) {
      const behavior = product.inventoryBehavior ?? (product.isService ? 'SERVICE' : 'RESALE');
      if (!expectedBehaviors.includes(behavior)) {
        throw new BadRequestException(
          `${entry.kind} lines require ${expectedBehaviors.join(' or ')} products`,
        );
      }
    }

    const productById = new Map(products.map((product) => [product.id, product]));
    const lines = entry.lines.map((line) => {
      if (entry.kind !== ProductionEntryKind.SHRINKAGE || line.unitCost > 0) return line;
      const product = productById.get(line.productId);
      return {
        ...line,
        unitCost: Number(product?.costPrice ?? 0),
        costEstimateSource: line.costEstimateSource ?? ('PRODUCT_COST' as const),
      };
    });

    const record = await this.prisma.productionEntry.create({
      data: {
        id: entry.id,
        tenantId: entry.tenantId,
        warehouseId: entry.warehouseId,
        kind: entry.kind,
        status: 'DRAFT',
        notes: entry.notes,
        batchCode: entry.batchCode ?? null,
        reasonNote: entry.reasonNote ?? null,
        operationKey: entry.operationKey,
        lines: {
          create: lines.map((line) => ({
            tenantId: entry.tenantId,
            productId: line.productId,
            quantity: line.quantity,
            unitCost: line.unitCost,
            costEstimateSource: line.costEstimateSource ?? null,
            approvedByUserId: line.approvedByUserId ?? null,
          })),
        },
      },
      include: { lines: true },
    });
    return this.toDomain(record);
  }

  async findAll(tenantId: string): Promise<ProductionEntryData[]> {
    const records = await this.prisma.productionEntry.findMany({
      where: { tenantId },
      include: { lines: true },
      orderBy: { createdAt: 'desc' },
    });
    return records.map((record) => this.toDomain(record));
  }

  async findById(tenantId: string, id: string): Promise<ProductionEntryData | null> {
    const record = await this.prisma.productionEntry.findFirst({
      where: { id, tenantId },
      include: { lines: true },
    });
    return record ? this.toDomain(record) : null;
  }

  async findByOperationKey(
    tenantId: string,
    operationKey: string,
  ): Promise<ProductionEntryData | null> {
    const record = await this.prisma.productionEntry.findFirst({
      where: { tenantId, operationKey },
      include: { lines: true },
    });
    return record ? this.toDomain(record) : null;
  }

  async post(tenantId: string, id: string, userId?: string): Promise<ProductionEntryData> {
    const entry = await this.findById(tenantId, id);
    if (!entry) throw new NotFoundException('Production entry not found');
    new ProductionEntry(entry).assertCanPost();

    if (entry.operationKey) {
      const existing = await this.findByOperationKey(tenantId, entry.operationKey);
      if (existing && existing.id !== entry.id && existing.status === 'POSTED') return existing;
    }

    return this.serialTransaction(async (tx) => {
      const claimed = await tx.productionEntry.updateMany({
        where: { id, tenantId, status: 'DRAFT' },
        data: { status: 'POSTED', postedAt: new Date(), postedById: userId ?? null },
      });
      if (claimed.count !== 1) {
        const current = await tx.productionEntry.findFirst({
          where: { id, tenantId },
          include: { lines: true },
        });
        if (current?.status === 'POSTED') return this.toDomain(current);
        throw new BadRequestException('Production entry is no longer in DRAFT status');
      }

      for (const line of entry.lines) {
        const before = await tx.stock.findUnique({
          where: {
            productId_warehouseId: { productId: line.productId, warehouseId: entry.warehouseId },
          },
          select: { quantity: true, committedQuantity: true },
        });
        const currentQty = Number(before?.quantity ?? 0);
        const operationKey = `${entry.operationKey ?? entry.id}:${line.id}:${entry.kind}`;

        if (
          entry.kind === ProductionEntryKind.CONSUMPTION ||
          entry.kind === ProductionEntryKind.SHRINKAGE
        ) {
          const available = Math.max(0, currentQty - Number(before?.committedQuantity ?? 0));
          if (available < line.quantity) {
            throw new BadRequestException(
              `Insufficient stock to consume product ${line.productId}`,
            );
          }
          const updated = await tx.stock.updateMany({
            where: {
              productId: line.productId,
              warehouseId: entry.warehouseId,
              quantity: { gte: line.quantity },
            },
            data: { quantity: { decrement: line.quantity } },
          });
          if (updated.count !== 1) {
            throw new BadRequestException(
              `Insufficient stock to consume product ${line.productId}`,
            );
          }
        } else {
          await tx.stock.upsert({
            where: {
              productId_warehouseId: { productId: line.productId, warehouseId: entry.warehouseId },
            },
            create: {
              productId: line.productId,
              warehouseId: entry.warehouseId,
              quantity: line.quantity,
            },
            update: { quantity: { increment: line.quantity } },
          });
        }

        const after = await tx.stock.findUnique({
          where: {
            productId_warehouseId: { productId: line.productId, warehouseId: entry.warehouseId },
          },
          select: { quantity: true },
        });
        await tx.stockMovement.create({
          data: {
            productId: line.productId,
            warehouseId: entry.warehouseId,
            type: entry.kind === ProductionEntryKind.OUTPUT ? 'in' : 'out',
            quantity: line.quantity,
            reason: resolveStockMovementReason(
              entry.kind === ProductionEntryKind.CONSUMPTION
                ? 'production_consumption'
                : entry.kind === ProductionEntryKind.SHRINKAGE
                  ? 'production_shrinkage'
                  : 'production_output',
              entry.kind === ProductionEntryKind.OUTPUT ? 'in' : 'out',
            ),
            referenceType:
              entry.kind === ProductionEntryKind.CONSUMPTION
                ? 'production_consumption'
                : entry.kind === ProductionEntryKind.SHRINKAGE
                  ? 'production_shrinkage'
                  : 'production_output',
            referenceId: entry.id,
            userId: userId ?? null,
            balanceBefore: currentQty,
            balanceAfter: Number(after?.quantity ?? 0),
            operationKey,
          },
        });
      }

      await tx.outboxEvent.upsert({
        where: { dedupeKey: `production-entry-posted:${entry.id}` },
        create: {
          tenantId,
          dedupeKey: `production-entry-posted:${entry.id}`,
          eventType: 'production.entry.posted',
          aggregateId: entry.id,
          payload: {
            entryId: entry.id,
            kind: entry.kind,
            warehouseId: entry.warehouseId,
            lines: entry.lines.map((line) => ({
              productId: line.productId,
              quantity: line.quantity,
              unitCost: line.unitCost,
            })),
          } as Prisma.InputJsonValue,
        },
        update: {},
      });

      const posted = await tx.productionEntry.findUniqueOrThrow({
        where: { id },
        include: { lines: true },
      });
      return this.toDomain(posted);
    });
  }

  async cancel(tenantId: string, id: string): Promise<ProductionEntryData> {
    const entry = await this.findById(tenantId, id);
    if (!entry) throw new NotFoundException('Production entry not found');
    new ProductionEntry(entry).assertCanCancel();
    const record = await this.prisma.productionEntry.update({
      where: { id, tenantId },
      data: { status: 'CANCELLED' },
      include: { lines: true },
    });
    return this.toDomain(record);
  }

  private async serialTransaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.$transaction(fn, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          timeout: 30000,
        });
      } catch (error: any) {
        if (error?.code !== 'P2034' || attempt >= 3) throw error;
      }
    }
  }

  private toDomain(record: ProductionEntryRecord): ProductionEntryData {
    return {
      id: record.id,
      tenantId: record.tenantId,
      warehouseId: record.warehouseId,
      kind: record.kind as ProductionEntryKind,
      status: record.status,
      notes: record.notes,
      batchCode: record.batchCode,
      reasonNote: record.reasonNote,
      operationKey: record.operationKey,
      postedAt: record.postedAt,
      postedById: record.postedById,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      lines: record.lines.map((line) => ({
        id: line.id,
        productId: line.productId,
        quantity: Number(line.quantity),
        unitCost: Number(line.unitCost),
        costEstimateSource:
          line.costEstimateSource as ProductionEntryData['lines'][number]['costEstimateSource'],
        approvedByUserId: line.approvedByUserId,
      })),
    };
  }
}
