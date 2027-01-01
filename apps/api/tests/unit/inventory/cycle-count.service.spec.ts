import { BadRequestException, ConflictException } from '@nestjs/common';

import { CycleCountService } from '@/modules/inventory/application/cycle-count.service';
import { InventoryRepository } from '@/modules/inventory/domain/inventory.repository.interface';

describe('CycleCountService', () => {
  let service: CycleCountService;
  let mockPrisma: any;
  let mockRepo: InventoryRepository;
  let mockIdempotency: any;

  beforeEach(() => {
    mockRepo = {
      adjustStockInTransaction: jest.fn(),
    } as unknown as InventoryRepository;

    mockPrisma = {
      warehouse: {
        findFirst: jest.fn().mockImplementation(({ where }) => {
          if (where.id === 'wh-invalid') return Promise.resolve(null);
          if (where.id === 'wh-1')
            return Promise.resolve({ id: 'wh-1', tenantId: where.tenantId, isActive: true });
          return Promise.resolve({ id: 'wh-default', tenantId: where.tenantId, isActive: true });
        }),
      },
      $transaction: jest.fn((fn: any) =>
        fn({
          cycleCount: {
            create: jest.fn(async ({ data }: any) => ({ id: 'cc-1', ...data })),
          },
          cycleCountLine: {
            create: jest.fn(async ({ data }: any) =>
              Promise.resolve({ id: `line-${data.productId}`, ...data }),
            ),
          },
        } as any),
      ),
    };

    mockIdempotency = {
      claim: jest.fn().mockResolvedValue({ replay: false, resultRef: null }),
      complete: jest.fn().mockResolvedValue(undefined),
      release: jest.fn().mockResolvedValue(undefined),
    };

    service = new CycleCountService(mockPrisma, mockRepo as any, mockIdempotency);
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

    it('should throw BadRequestException if lineReason is invalid', async () => {
      await expect(
        service.postCycleCountWithLines(
          'tenant-1',
          null,
          'PHYSICAL_COUNT',
          [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: 12, lineReason: 'INVALID' }],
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

  describe('warehouse resolution', () => {
    it('should resolve active warehouse when warehouseId is omitted', async () => {
      const res = await service.postCycleCountWithLines('tenant-1', null, 'PHYSICAL_COUNT', [
        { productId: 'prod-1', systemQuantity: 10, countedQuantity: 10 },
      ]);
      expect(mockPrisma.warehouse.findFirst).toHaveBeenCalledWith({
        where: { tenantId: 'tenant-1', isActive: true },
        orderBy: { createdAt: 'asc' },
      });
      expect(res.cycleCount.warehouseId).toBe('wh-default');
    });

    it('should throw BadRequestException when no active warehouse exists and warehouseId is omitted', async () => {
      mockPrisma.warehouse.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.postCycleCountWithLines('tenant-1', null, 'PHYSICAL_COUNT', [
          { productId: 'prod-1', systemQuantity: 10, countedQuantity: 10 },
        ]),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when specified warehouseId is invalid or inactive', async () => {
      await expect(
        service.postCycleCountWithLines('tenant-1', 'wh-invalid', 'PHYSICAL_COUNT', [
          { productId: 'prod-1', systemQuantity: 10, countedQuantity: 10 },
        ]),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('idempotency', () => {
    it('should handle idempotent replay when operationId is provided', async () => {
      const cachedResult = { cycleCount: { id: 'cc-cached' }, lines: [], message: 'cached' };
      mockIdempotency.claim.mockResolvedValueOnce({
        replay: true,
        resultRef: JSON.stringify(cachedResult),
      });

      const res = await service.postCycleCountWithLines(
        'tenant-1',
        null,
        'PHYSICAL_COUNT',
        [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: 10 }],
        undefined,
        undefined,
        'op-123',
      );

      expect(res).toEqual(cachedResult);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('should throw ConflictException if replay resultRef is missing or invalid during replay', async () => {
      mockIdempotency.claim.mockResolvedValueOnce({
        replay: true,
        resultRef: null,
      });

      await expect(
        service.postCycleCountWithLines(
          'tenant-1',
          null,
          'PHYSICAL_COUNT',
          [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: 10 }],
          undefined,
          undefined,
          'op-123',
        ),
      ).rejects.toThrow(ConflictException);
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
      const [, params] = (mockRepo.adjustStockInTransaction as jest.Mock).mock.calls[0];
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
      const [, params] = (mockRepo.adjustStockInTransaction as jest.Mock).mock.calls[0];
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
        [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: 12, lineReason: 'SHRINKAGE' }],
        undefined,
      );

      expect(mockRepo.adjustStockInTransaction).toHaveBeenCalledTimes(1);
      const [, params] = (mockRepo.adjustStockInTransaction as jest.Mock).mock.calls[0];
      expect(params.operationId).toBe('cycle-count:cc-1:line-prod-1');
    });
  });
});
