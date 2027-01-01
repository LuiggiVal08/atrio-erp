import { Inject, Injectable, BadRequestException } from '@nestjs/common';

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
    countedById?: string | undefined,
  ) {
    // Validate reason is non-empty and in CycleCountReason
    if (!reason || reason.trim() === '') {
      throw new BadRequestException('Reason is required');
    }
    if (!this.cycleCountReasons.includes(reason as any)) {
      throw new BadRequestException(
        `Invalid reason. Must be one of: ${this.cycleCountReasons.join(', ')}`,
      );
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

    return this.prisma.$transaction(async (tx) => {
      // 1. Create CycleCount header with status POSTED
      const cycleCount = await tx.cycleCount.create({
        data: {
          tenantId,
          warehouseId,
          status: 'POSTED' as const,
          reason: reason as any,
          notes: undefined,
          countedById,
          countedAt: new Date(),
        },
      });

      // 2. Create CycleCountLine entries and compute variances
      const lineRecords = await Promise.all(
        lines.map((line) =>
          tx.cycleCountLine.create({
            data: {
              tenantId,
              cycleCountId: cycleCount.id,
              productId: line.productId,
              lotId: line.lotId,
              systemQuantity: line.systemQuantity,
              countedQuantity: line.countedQuantity,
              variance: line.countedQuantity - line.systemQuantity,
              lineReason: (line.lineReason ?? reason) as any,
            },
          }),
        ),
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
        const operationId = `cycle-count:${cycleCount.id}:${line.id}`;

        await this.repo.adjustStockInTransaction(tx, {
          tenantId,
          productId: line.productId,
          warehouseId: warehouseId ?? '',
          type,
          quantity: absQuantity,
          reason: line.lineReason ?? reason,
          movementReason,
          operationId,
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
  }
}
