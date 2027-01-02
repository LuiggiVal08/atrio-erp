import {
  Inject,
  Injectable,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { CycleCountReason } from '@prisma/client';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { InventoryRepository } from '../domain/inventory.repository.interface';

@Injectable()
export class CycleCountService {
  private readonly cycleCountReasons = [
    CycleCountReason.PHYSICAL_COUNT,
    CycleCountReason.SHRINKAGE,
    CycleCountReason.FOUND_OVERAGE,
    CycleCountReason.DAMAGE,
    CycleCountReason.EXPIRED,
    CycleCountReason.AUDIT_CORRECTION,
  ] as const;

  constructor(
    private readonly prisma: PrismaService,
    @Inject('InventoryRepository') private readonly repo: InventoryRepository,
    @Optional() private readonly idempotency?: OperationIdempotencyService,
  ) {}

  async postCycleCountWithLines(
    tenantId: string,
    warehouseId: string | null,
    reason: CycleCountReason | string,
    lines: Array<{
      productId: string;
      lotId?: string | null;
      systemQuantity: number;
      countedQuantity: number;
      lineReason?: CycleCountReason | string | null;
    }>,
    countedById?: string | null,
    notes?: string,
    operationId?: string,
  ) {
    const payload = { warehouseId, reason, notes, lines };
    const claim =
      operationId && this.idempotency
        ? {
            tenantId,
            operationType: 'inventory.cycle_count.post',
            operationId,
            payloadHash: OperationIdempotencyService.hashPayload(payload),
          }
        : null;

    if (claim) {
      const { replay, resultRef } = await this.idempotency!.claim(claim);
      if (replay) {
        if (!resultRef) throw new ConflictException('operationId is still being processed');
        const cached = OperationIdempotencyService.parseResult<any>(resultRef);
        if (cached) return cached;
        throw new ConflictException('operationId was already used for a different result');
      }
    }

    // Validate reason
    if (!reason || (typeof reason === 'string' && reason.trim() === '')) {
      throw new BadRequestException('Reason is required');
    }
    if (!Object.values(CycleCountReason).includes(reason as CycleCountReason)) {
      throw new BadRequestException(
        `Invalid reason. Must be one of: ${Object.values(CycleCountReason).join(', ')}`,
      );
    }
    const typedReason = reason as CycleCountReason;

    // Validate each line's lineReason if provided
    for (const line of lines) {
      if (line.lineReason !== undefined && line.lineReason !== null && line.lineReason !== '') {
        if (!Object.values(CycleCountReason).includes(line.lineReason as CycleCountReason)) {
          throw new BadRequestException(
            `Invalid lineReason. Must be one of: ${Object.values(CycleCountReason).join(', ')}`,
          );
        }
      }
    }

    // Validate each line has finite non-negative systemQuantity/countedQuantity
    for (const line of lines) {
      if (!Number.isFinite(line.systemQuantity) || line.systemQuantity < 0) {
        throw new BadRequestException(
          `Line for product ${line.productId}: systemQuantity must be finite and non-negative`,
        );
      }
      if (!Number.isFinite(line.countedQuantity) || line.countedQuantity < 0) {
        throw new BadRequestException(
          `Line for product ${line.productId}: countedQuantity must be finite and non-negative`,
        );
      }
    }

    // Validate duplicate product lines (same productId and lotId or productId without lotId)
    const seenProductLots = new Set<string>();
    for (const line of lines) {
      const key = `${line.productId}:${line.lotId ?? ''}`;
      if (seenProductLots.has(key)) {
        throw new BadRequestException(
          'Duplicate product lines for the same product and lot are not supported; consolidate the count',
        );
      }
      seenProductLots.add(key);
    }
    let resolvedWarehouseId: string;
    if (warehouseId) {
      const found = await this.prisma.warehouse.findFirst({
        where: { id: warehouseId, tenantId, isActive: true },
      });
      if (!found) {
        throw new BadRequestException('Active warehouse is required for cycle count');
      }
      resolvedWarehouseId = found.id;
    } else {
      const activeWh = await this.prisma.warehouse.findFirst({
        where: { tenantId, isActive: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!activeWh) {
        throw new BadRequestException('Active warehouse is required for cycle count');
      }
      resolvedWarehouseId = activeWh.id;
    }

    // Validate products tenant-scoped before transaction
    const productIds = [...new Set(lines.map((l) => l.productId))];
    const foundProducts = await this.prisma.product.findMany({
      where: { tenantId, id: { in: productIds } },
      select: { id: true },
    });
    if (foundProducts.length !== productIds.length) {
      throw new BadRequestException('One or more products not found for tenant');
    }

    let txCommitted = false;
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        // 1. Create CycleCount header with status POSTED
        const cycleCount = await tx.cycleCount.create({
          data: {
            tenantId,
            warehouseId: resolvedWarehouseId,
            status: 'POSTED',
            reason: typedReason,
            notes,
            countedById: countedById ?? undefined,
            countedAt: new Date(),
            postedAt: new Date(),
          },
        });

        // 2. Create CycleCountLine entries and compute variances
        const lineRecords = await Promise.all(
          lines.map(async (line) => {
            const validLineReason = (line.lineReason ?? typedReason) as CycleCountReason;
            let resolvedLotId: string | null = null;
            const variance = Number(line.countedQuantity) - Number(line.systemQuantity);

            if (variance !== 0 && line.lotId) {
              const lot = await tx.stockLot.findFirst({
                where: {
                  id: line.lotId,
                  tenantId,
                  warehouseId: resolvedWarehouseId,
                  productId: line.productId,
                },
              });
              if (!lot) {
                throw new BadRequestException('Lot not found for tenant/warehouse/product');
              }
              resolvedLotId = lot.id;
            } else if (line.lotId) {
              resolvedLotId = line.lotId;
            }

            return tx.cycleCountLine.create({
              data: {
                tenantId,
                cycleCountId: cycleCount.id,
                productId: line.productId,
                lotId: resolvedLotId,
                systemQuantity: line.systemQuantity,
                countedQuantity: line.countedQuantity,
                variance,
                lineReason: validLineReason,
              },
            });
          }),
        );

        // 3. For each non-zero variance, call adjustStockInTransaction
        for (const line of lineRecords) {
          const variance = Number(line.countedQuantity) - Number(line.systemQuantity);
          if (variance === 0) {
            continue;
          }

          const movementReason = variance > 0 ? 'CYCLE_COUNT_IN' : 'CYCLE_COUNT_OUT';
          const absQuantity = Math.abs(variance);
          const type = variance > 0 ? 'in' : 'out';
          const operationIdLine = `cycle-count:${cycleCount.id}:${line.id}`;

          let lotDetails: { lotNumber?: string; serialNumber?: string; expirationDate?: string } =
            {};
          if (line.lotId) {
            const lot = await tx.stockLot.findFirst({
              where: {
                id: line.lotId,
                tenantId,
                warehouseId: resolvedWarehouseId,
                productId: line.productId,
              },
            });
            if (lot) {
              lotDetails = {
                lotNumber: lot.lotNumber ?? undefined,
                serialNumber: lot.serialNumber ?? undefined,
                expirationDate: lot.expirationDate ? lot.expirationDate.toISOString() : undefined,
              };
            }
          }

          await this.repo.adjustStockInTransaction(tx, {
            tenantId,
            productId: line.productId,
            warehouseId: resolvedWarehouseId,
            type,
            quantity: absQuantity,
            expectedQuantity: Number(line.systemQuantity),
            reason: line.lineReason ?? typedReason,
            movementReason,
            operationId: operationIdLine,
            referenceType: 'CYCLE_COUNT',
            referenceId: cycleCount.id,
            lotId: line.lotId ?? undefined,
            ...lotDetails,
          });
        }

        return {
          cycleCount,
          lines: lineRecords,
          message:
            'Cycle count posted successfully. Stock adjustments applied for non-zero variances.',
        };
      });

      txCommitted = true;
      if (claim) {
        await this.idempotency!.complete(claim, JSON.stringify(result));
      }
      return result;
    } catch (error) {
      if (claim && !txCommitted) {
        await this.idempotency!.release(claim);
      }
      throw error;
    }
  }
}
