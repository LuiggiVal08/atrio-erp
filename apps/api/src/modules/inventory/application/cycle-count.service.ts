import {
  Inject,
  Injectable,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { InventoryRepository } from '../domain/inventory.repository.interface';

@Injectable()
export class CycleCountService {
  private readonly cycleCountReasons = [
    'PHYSICAL_COUNT',
    'SHRINKAGE',
    'FOUND_OVERAGE',
    'DAMAGE',
    'EXPIRED',
    'AUDIT_CORRECTION',
  ] as const;

  constructor(
    private readonly prisma: PrismaService,
    @Inject('InventoryRepository') private readonly repo: InventoryRepository,
    @Optional() private readonly idempotency?: OperationIdempotencyService,
  ) {}

  async postCycleCountWithLines(
    tenantId: string,
    warehouseId: string | null,
    reason: string,
    lines: Array<{
      productId: string;
      lotId?: string | null;
      systemQuantity: number;
      countedQuantity: number;
      lineReason?: string | null;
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

    try {
      // Validate reason is non-empty and in CycleCountReason
      if (!reason || reason.trim() === '') {
        throw new BadRequestException('Reason is required');
      }
      if (!this.cycleCountReasons.includes(reason as any)) {
        throw new BadRequestException(
          `Invalid reason. Must be one of: ${this.cycleCountReasons.join(', ')}`,
        );
      }

      // Validate each line's lineReason if provided
      for (const line of lines) {
        if (line.lineReason !== undefined && line.lineReason !== null && line.lineReason !== '') {
          if (!this.cycleCountReasons.includes(line.lineReason as any)) {
            throw new BadRequestException(
              `Invalid lineReason. Must be one of: ${this.cycleCountReasons.join(', ')}`,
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

      // Resolve Warehouse UNA vez ANTES de $transaction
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

      const result = await this.prisma.$transaction(async (tx) => {
        // 1. Create CycleCount header with status POSTED
        const cycleCount = await tx.cycleCount.create({
          data: {
            tenantId,
            warehouseId: resolvedWarehouseId,
            status: 'POSTED' as const,
            reason: reason as (typeof this.cycleCountReasons)[number],
            notes,
            countedById: countedById ?? undefined,
            countedAt: new Date(),
          },
        });

        // 2. Create CycleCountLine entries and compute variances
        const lineRecords = await Promise.all(
          lines.map((line) => {
            const validLineReason = (line.lineReason ??
              reason) as (typeof this.cycleCountReasons)[number];
            return tx.cycleCountLine.create({
              data: {
                tenantId,
                cycleCountId: cycleCount.id,
                productId: line.productId,
                lotId: line.lotId,
                systemQuantity: line.systemQuantity,
                countedQuantity: line.countedQuantity,
                variance: line.countedQuantity - line.systemQuantity,
                lineReason: validLineReason,
              },
            });
          }),
        );

        // 3. For each non-zero variance, call adjustStockInTransaction
        for (const line of lineRecords) {
          const variance = Number(line.countedQuantity) - Number(line.systemQuantity);
          if (variance === 0) {
            // Skip zero variance
            continue;
          }

          const movementReason = variance > 0 ? 'CYCLE_COUNT_IN' : 'CYCLE_COUNT_OUT';
          const absQuantity = Math.abs(variance);
          const type = variance > 0 ? 'in' : 'out';
          const operationIdLine = `cycle-count:${cycleCount.id}:${line.id}`;

          await this.repo.adjustStockInTransaction(tx, {
            tenantId,
            productId: line.productId,
            warehouseId: resolvedWarehouseId,
            type,
            quantity: absQuantity,
            reason: line.lineReason ?? reason,
            movementReason,
            operationId: operationIdLine,
            referenceType: 'CYCLE_COUNT',
            referenceId: cycleCount.id,
          });
        }

        return {
          cycleCount,
          lines: lineRecords,
          message:
            'Cycle count posted successfully. Stock adjustments applied for non-zero variances.',
        };
      });

      if (claim) {
        await this.idempotency!.complete(claim, JSON.stringify(result));
      }
      return result;
    } catch (error) {
      if (claim) {
        await this.idempotency!.release(claim);
      }
      throw error;
    }
  }
}
