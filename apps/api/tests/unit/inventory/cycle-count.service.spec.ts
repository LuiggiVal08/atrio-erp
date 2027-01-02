import { BadRequestException } from '@nestjs/common';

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
      product: {
        findMany: jest.fn(async ({ where }) => (where.id?.in ?? []).map((id: string) => ({ id }))),
      },
      stockLot: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn((fn: any) =>
        fn({
          cycleCount: {
            create: jest.fn(async ({ data }: any) => ({
              id: 'cc-1',
              postedAt: new Date(),
              ...data,
            })),
          },
          cycleCountLine: {
            create: jest.fn(async ({ data }: any) =>
              Promise.resolve({ id: `line-${data.productId}`, ...data }),
            ),
          },
          stockLot: {
            findFirst: jest.fn().mockResolvedValue(null),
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

    it('should throw BadRequestException and not create cycleCount if product is missing or belongs to another tenant', async () => {
      mockPrisma.product.findMany.mockResolvedValueOnce([{ id: 'prod-1' }]); // prod-2 missing
      await expect(
        service.postCycleCountWithLines('tenant-1', null, 'PHYSICAL_COUNT', [
          { productId: 'prod-1', systemQuantity: 10, countedQuantity: 10 },
          { productId: 'prod-2', systemQuantity: 5, countedQuantity: 5 },
        ]),
      ).rejects.toThrow(BadRequestException);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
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

  describe('stock adjustment and expectedQuantity', () => {
    it('should pass expectedQuantity = systemQuantity to adjustStockInTransaction for positive variance', async () => {
      await service.postCycleCountWithLines('tenant-1', null, 'PHYSICAL_COUNT', [
        { productId: 'prod-1', systemQuantity: 10, countedQuantity: 15 },
      ]);
      expect(mockRepo.adjustStockInTransaction).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({
          expectedQuantity: 10,
          quantity: 5,
          type: 'in',
          movementReason: 'CYCLE_COUNT_IN',
          operationId: expect.stringMatching(/^cycle-count:cc-1:line-/),
        }),
      );
    });

    it('should handle negative variance correctly (type out, CYCLE_COUNT_OUT)', async () => {
      await service.postCycleCountWithLines('tenant-1', null, 'PHYSICAL_COUNT', [
        { productId: 'prod-1', systemQuantity: 10, countedQuantity: 7 },
      ]);
      expect(mockRepo.adjustStockInTransaction).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({
          expectedQuantity: 10,
          quantity: 3,
          type: 'out',
          movementReason: 'CYCLE_COUNT_OUT',
          operationId: expect.stringMatching(/^cycle-count:cc-1:line-/),
        }),
      );
    });

    it('should skip adjustStockInTransaction for zero variance', async () => {
      await service.postCycleCountWithLines('tenant-1', null, 'PHYSICAL_COUNT', [
        { productId: 'prod-1', systemQuantity: 10, countedQuantity: 10 },
      ]);
      expect(mockRepo.adjustStockInTransaction).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException on duplicate product lines', async () => {
      await expect(
        service.postCycleCountWithLines('tenant-1', null, 'PHYSICAL_COUNT', [
          { productId: 'prod-1', systemQuantity: 10, countedQuantity: 10 },
          { productId: 'prod-1', systemQuantity: 5, countedQuantity: 5 },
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

    it('should complete idempotency claim on successful transaction and NOT call release if complete succeeds', async () => {
      await service.postCycleCountWithLines(
        'tenant-1',
        null,
        'PHYSICAL_COUNT',
        [{ productId: 'prod-1', systemQuantity: 10, countedQuantity: 10 }],
        undefined,
        undefined,
        'op-123',
      );

      expect(mockIdempotency.complete).toHaveBeenCalled();
      expect(mockIdempotency.release).not.toHaveBeenCalled();
    });

    it('should release idempotency claim if transaction throws an error', async () => {
      mockPrisma.$transaction.mockRejectedValueOnce(new Error('DB error'));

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
      ).rejects.toThrow('DB error');

      expect(mockIdempotency.release).toHaveBeenCalled();
    });

    it('should NOT call release if complete throws after successful transaction', async () => {
      mockIdempotency.complete.mockRejectedValueOnce(new Error('Cache error'));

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
      ).rejects.toThrow('Cache error');

      expect(mockIdempotency.release).not.toHaveBeenCalled();
    });
  });
});
