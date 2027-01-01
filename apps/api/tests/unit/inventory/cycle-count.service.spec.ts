import { BadRequestException } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CycleCountService } from '@/modules/inventory/application/cycle-count.service';
import { InventoryRepository } from '@/modules/inventory/domain/inventory.repository.interface';

const mockCycleCountReasons = [
  'PHYSICAL_COUNT',
  'SHRINKAGE',
  'FOUND_OVERAGE',
  'DAMAGE',
  'EXPIRED',
  'AUDIT_CORRECTION',
] as const;

describe('CycleCountService', () => {
  let service: CycleCountService;
  let mockPrisma: PrismaService;
  let mockRepo: InventoryRepository;

  beforeEach(() => {
    mockRepo = {
      adjustStockInTransaction: jest.fn(),
    } as unknown as InventoryRepository;

    mockPrisma = {
      $transaction: jest.fn((fn: any) =>
        fn({
          cycleCount: {
            create: jest.fn().mockResolvedValue({ id: 'cc-1' }),
          },
          cycleCountLine: {
            create: jest.fn(async ({ data }: any) =>
              Promise.resolve({ id: `line-${data.productId}`, ...data }),
            ),
          },
        } as any),
      ),
    } as unknown as PrismaService;

    // Pass repo directly to constructor to avoid @Inject decorator issues
    service = new CycleCountService(mockPrisma, mockRepo as any);
  });

  describe('validation', () => {
    it('should throw BadRequestException if reason is empty', async () => {
      await expect(
        service.postCycleCountWithLines(
          'tenant-1',
          null,
          '',
          [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: 12 }],
          undefined,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if reason is not valid', async () => {
      await expect(
        service.postCycleCountWithLines(
          'tenant-1',
          null,
          'INVALID_REASON',
          [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: 12 }],
          undefined,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if systemQuantity is negative', async () => {
      await expect(
        service.postCycleCountWithLines(
          'tenant-1',
          null,
          'PHYSICAL_COUNT',
          [{ productId: 'prod-1', systemQuantity: -1, countedQuantity: 12 }],
          undefined,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if countedQuantity is negative', async () => {
      await expect(
        service.postCycleCountWithLines(
          'tenant-1',
          null,
          'PHYSICAL_COUNT',
          [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: -5 }],
          undefined,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('zero variance skip', () => {
    it('should skip adjustStockInTransaction when variance is zero', async () => {
      await service.postCycleCountWithLines(
        'tenant-1',
        null,
        'PHYSICAL_COUNT',
        [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: 10 }],
        undefined,
      );

      expect(mockRepo.adjustStockInTransaction).not.toHaveBeenCalled();
    });
  });

  describe('variance mapping', () => {
    it('should map positive variance to CYCLE_COUNT_IN and type: in', async () => {
      await service.postCycleCountWithLines(
        'tenant-1',
        null,
        'PHYSICAL_COUNT',
        [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: 15 }],
        undefined,
      );

      expect(mockRepo.adjustStockInTransaction).toHaveBeenCalledTimes(1);
      const [, params] = mockRepo.adjustStockInTransaction.mock.calls[0];
      expect(params.movementReason).toBe('CYCLE_COUNT_IN');
      expect(params.type).toBe('in');
      expect(params.quantity).toBe(5);
      expect(params.reason).toBe('PHYSICAL_COUNT');
      expect(params.referenceType).toBe('CYCLE_COUNT');
      expect(params.referenceId).toBe('cc-1');
      expect(params.operationId).toBe('cycle-count:cc-1:line-prod-1');
    });

    it('should map negative variance to CYCLE_COUNT_OUT and type: out', async () => {
      await service.postCycleCountWithLines(
        'tenant-1',
        null,
        'PHYSICAL_COUNT',
        [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: 5 }],
        undefined,
      );

      expect(mockRepo.adjustStockInTransaction).toHaveBeenCalledTimes(1);
      const [, params] = mockRepo.adjustStockInTransaction.mock.calls[0];
      expect(params.movementReason).toBe('CYCLE_COUNT_OUT');
      expect(params.type).toBe('out');
      expect(params.quantity).toBe(5);
      expect(params.reason).toBe('PHYSICAL_COUNT');
      expect(params.referenceType).toBe('CYCLE_COUNT');
      expect(params.referenceId).toBe('cc-1');
    });

    it('should generate stable operationId with cycleCount.id and line.id pattern', async () => {
      await service.postCycleCountWithLines(
        'tenant-1',
        null,
        'PHYSICAL_COUNT',
        [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: 12, lineReason: 'ADJUST' }],
        undefined,
      );

      expect(mockRepo.adjustStockInTransaction).toHaveBeenCalledTimes(1);
      const [, params] = mockRepo.adjustStockInTransaction.mock.calls[0];
      expect(params.operationId).toBe('cycle-count:cc-1:line-prod-1');
    });
  });
});
