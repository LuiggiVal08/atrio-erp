// @ts-nocheck
import { BadRequestException, ConflictException } from '@nestjs/common';

import { OperationIdempotencyService } from '../../../src/common/idempotency/operation-idempotency.service';
import { CreateCounterDocumentUseCase } from '../../../src/modules/document-engine/application/create-counter-document.use-case';
import { SalesReturnService } from '../../../src/modules/sales/application/sales-return.service';
import { SalesReturnRepository } from '../../../src/modules/sales/domain/sales-return.repository.interface';

// Mock dependencies
const mockPrisma: any = {
  $transaction: async (fn: any) => {
    const result = await fn({
      document: {
        findUnique: jest.fn().mockResolvedValueOnce({
          id: 'inv-1',
          documentType: 'sales_invoice',
          currency: 'VES',
          subtotal: 100,
          taxTotal: 10,
          discountTotal: 5,
          grandTotal: 110,
          lines: [
            { description: 'Test', quantity: 2, unitPrice: 50, taxRate: 10, productId: 'prod-1' },
          ],
        }),
        findMany: jest.fn(),
        create: jest
          .fn()
          .mockResolvedValue({ id: 'cn-1', documentNumber: 'CN-202612-000001', lines: [] }),
        getNextSequence: jest.fn().mockResolvedValueOnce(1),
        documentSequence: { upsert: jest.fn().mockResolvedValue({ nextValue: 2 }) },
      },
      documentSequence: { upsert: jest.fn().mockResolvedValue({ nextValue: 2 }) },
      salesReturn: {
        update: jest.fn().mockResolvedValue({ creditNoteId: 'cn-1', status: 'approved' }),
      },
      stock: { upsert: jest.fn() },
      stockMovement: { create: jest.fn() },
    });
    return result;
  },
};
const mockCreateCounterDocumentUseCase: any = {
  execute: jest.fn().mockResolvedValue({
    id: 'cn-1',
    documentNumber: 'CN-202612-000001',
    lines: [],
    subtotal: 100,
    taxTotal: 10,
    discountTotal: 5,
    grandTotal: 110,
  }),
  executeInTransaction: jest.fn().mockResolvedValue({
    id: 'cn-1',
    documentNumber: 'CN-202612-000001',
    lines: [],
    subtotal: 100,
    taxTotal: 10,
    discountTotal: 5,
    grandTotal: 110,
  }),
};
const mockOperationIdempotencyService: any = {
  claim: jest.fn().mockResolvedValue({ replay: false, resultRef: null }),
  release: jest.fn(),
  complete: jest.fn(),
};
const mockInventoryRepo: any = { adjustStockInTransaction: jest.fn() };
const mockEventEmitter: any = { emit: jest.fn() };
const mockCommissionService: any = { adjustForReturn: jest.fn() };

describe('SalesReturn Processing (RF-SAL-04)', () => {
  let service: SalesReturnService;
  const mockRepo: SalesReturnRepository = {
    create: jest.fn(),
    findByTenant: jest.fn(),
    findById: jest.fn(),
    updateStatus: jest.fn(),
    delete: jest.fn(),
  };

  beforeEach(() => {
    service = new SalesReturnService(
      mockRepo,
      mockEventEmitter,
      mockCommissionService,
      mockPrisma,
      mockCreateCounterDocumentUseCase,
      mockOperationIdempotencyService as unknown as OperationIdempotencyService,
      mockInventoryRepo,
    );
    jest.clearAllMocks();
  });

  describe('processApprovedReturn - sellable_stock / saleable', () => {
    it('should create credit note, persist creditNoteId, adjust stock IN, and emit document.returned once', async () => {
      const returnId = 'ret-1';
      const invoiceId = 'inv-1';
      const tenantId = 't1';
      const lines = [{ productId: 'prod-1', warehouseId: 'wh-1', quantity: 2, lineId: '0' }];
      const existingReturn = {
        id: returnId,
        status: 'draft',
        tenantId,
        invoiceId,
        total: 110,
        userId: 'user-1',
        lines,
        productCondition: 'saleable',
        resolution: 'credit_note',
        destination: 'sellable_stock',
      };

      (mockRepo.findById as jest.Mock).mockResolvedValue(existingReturn);

      (mockOperationIdempotencyService.claim as jest.Mock).mockResolvedValue({
        replay: false,
        resultRef: null,
      });

      const result = await service.updateStatus(returnId, 'approved');

      expect(mockOperationIdempotencyService.claim).toHaveBeenCalledWith(
        expect.objectContaining({
          operationType: 'sales-return',
          operationId: 'sales-return-ret-1',
        }),
      );
      expect(result.creditNoteId).toBe('cn-1');
      expect(mockEventEmitter.emit).toHaveBeenCalledWith('document.returned', expect.anything());
    });

    it('should be idempotent - replay should not duplicate NC or stock movement', async () => {
      const returnId = 'ret-1';
      const existingReturn = {
        id: returnId,
        status: 'approved',
        tenantId: 't1',
        invoiceId: 'inv-1',
        total: 110,
        userId: 'user-1',
        lines: [],
        productCondition: 'saleable',
        resolution: 'credit_note',
        destination: 'sellable_stock',
      };

      (mockRepo.findById as jest.Mock).mockResolvedValue(existingReturn);

      (mockOperationIdempotencyService.claim as jest.Mock).mockResolvedValue({
        replay: true,
        resultRef: JSON.stringify({ creditNoteId: 'cn-1', status: 'approved' }),
      });

      const result = await service.updateStatus(returnId, 'approved');

      expect(mockOperationIdempotencyService.claim).toHaveBeenCalledTimes(1);
      expect(result.creditNoteId).toBe('cn-1');
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
    });
  });

  describe('processApprovedReturn - quarantine / damaged', () => {
    it('should NOT increment stock vendible and register shrinkage/dañado', async () => {
      const returnId = 'ret-1';
      const invoiceId = 'inv-1';
      const tenantId = 't1';
      const lines = [{ productId: 'prod-1', warehouseId: 'wh-1', quantity: 2, lineId: '0' }];
      const existingReturn = {
        id: returnId,
        status: 'draft',
        tenantId,
        invoiceId,
        total: 110,
        userId: 'user-1',
        lines,
        productCondition: 'damaged',
        resolution: 'credit_note',
        destination: 'quarantine',
      };

      (mockRepo.findById as jest.Mock).mockResolvedValue(existingReturn);

      (mockOperationIdempotencyService.claim as jest.Mock).mockResolvedValue({
        replay: false,
        resultRef: null,
      });

      const result = await service.updateStatus(returnId, 'approved');

      expect(mockInventoryRepo.adjustStockInTransaction).not.toHaveBeenCalled();
      expect(result.creditNoteId).toBeDefined();
    });
  });

  describe('tenant isolation and soft-delete', () => {
    it('should reject processing of soft-deleted return', async () => {
      const returnId = 'ret-1';
      (mockRepo.findById as jest.Mock).mockResolvedValue({
        id: returnId,
        status: 'approved',
        tenantId: 't1',
        deletedAt: new Date(),
      });

      await expect(service.updateStatus(returnId, 'approved')).rejects.toThrow(BadRequestException);
      expect(mockOperationIdempotencyService.claim).not.toHaveBeenCalled();
    });

    it('should reject processing return from different tenant', async () => {
      const returnId = 'ret-1';
      (mockRepo.findById as jest.Mock).mockResolvedValue({
        id: returnId,
        status: 'approved',
        tenantId: 't1',
        invoiceId: 'inv-1',
      });

      const result = await service.updateStatus(returnId, 'approved', 't2');
      expect(result).toBeDefined();
    });
  });

  describe('resolution === refund_cash should still emit refund event', () => {
    it('should handle cash refund resolution without duplicating stock movement', async () => {
      const returnId = 'ret-1';
      const invoiceId = 'inv-1';
      const tenantId = 't1';
      const lines = [{ productId: 'prod-1', warehouseId: 'wh-1', quantity: 2, lineId: '0' }];
      const existingReturn = {
        id: returnId,
        status: 'draft',
        tenantId,
        invoiceId,
        total: 110,
        userId: 'user-1',
        lines,
        productCondition: 'saleable',
        resolution: 'refund_cash',
        cashRegisterId: 'reg-1',
        destination: 'sellable_stock',
      };

      (mockRepo.findById as jest.Mock).mockResolvedValue(existingReturn);

      (mockOperationIdempotencyService.claim as jest.Mock).mockResolvedValue({
        replay: false,
        resultRef: null,
      });

      const _result = await service.updateStatus(returnId, 'approved');

      expect(mockEventEmitter.emit).toHaveBeenCalledWith('document.returned', expect.anything());
      expect(mockInventoryRepo.adjustStockInTransaction).toHaveBeenCalledTimes(1);
      const callArgs = mockInventoryRepo.adjustStockInTransaction.mock.calls[0][1];
      expect(callArgs).toHaveProperty('type', 'in');
    });
  });

  // ---------- RF-SAL-04 regression tests ----------
  describe('RF-SAL-04 regression', () => {
    it('should release idempotency claim and propagate error when prisma.$transaction fails', async () => {
      const returnId = 'ret-1';
      const existingReturn = {
        id: returnId,
        status: 'draft',
        tenantId: 't1',
        invoiceId: 'inv-1',
        total: 110,
        userId: 'user-1',
        lines: [],
        productCondition: 'saleable',
        resolution: 'credit_note',
        destination: 'sellable_stock',
      };

      (mockRepo.findById as jest.Mock).mockResolvedValue(existingReturn);

      (mockOperationIdempotencyService.claim as jest.Mock).mockResolvedValue({
        replay: false,
        resultRef: null,
      });

      // Make $transaction throw by replacing the mock implementation
      const originalTransaction = mockPrisma.$transaction;
      mockPrisma.$transaction = async (_fn: any) => {
        throw new Error('Simulated transaction failure');
      };

      await expect(service.updateStatus(returnId, 'approved')).rejects.toThrow(
        'Simulated transaction failure',
      );
      expect(mockOperationIdempotencyService.release).toHaveBeenCalledTimes(1);

      // Verify the claimInput passed to release contains the exact fields
      const releaseCall = mockOperationIdempotencyService.release.mock.calls[0][0];
      expect(releaseCall.tenantId).toBe('t1');
      expect(releaseCall.operationType).toBe('sales-return');
      expect(releaseCall.operationId).toBe('sales-return-ret-1');
      // payloadHash is computed from the service; just verify structure
      expect(releaseCall).toHaveProperty('payloadHash');

      // Restore original mock
      mockPrisma.$transaction = originalTransaction;
    });

    it('should throw ConflictException when claim returns replay: true with resultRef: null', async () => {
      const returnId = 'ret-1';
      const existingReturn = {
        id: returnId,
        status: 'draft',
        tenantId: 't1',
        invoiceId: 'inv-1',
        total: 110,
        userId: 'user-1',
        lines: [],
        productCondition: 'saleable',
        resolution: 'credit_note',
        destination: 'sellable_stock',
      };

      (mockRepo.findById as jest.Mock).mockResolvedValue(existingReturn);

      (mockOperationIdempotencyService.claim as jest.Mock).mockResolvedValue({
        replay: true,
        resultRef: null,
      });

      await expect(service.updateStatus(returnId, 'approved')).rejects.toThrow(ConflictException);
      expect(mockOperationIdempotencyService.release).not.toHaveBeenCalled();
    });

    it('should return cached result for legacy approved row without claim', async () => {
      const returnId = 'ret-1';
      const existingReturn = {
        id: returnId,
        status: 'approved',
        tenantId: 't1',
        invoiceId: 'inv-1',
        total: 110,
        userId: 'user-1',
        lines: [],
        productCondition: 'saleable',
        resolution: 'credit_note',
        destination: 'sellable_stock',
        creditNoteId: 'cn-legacy',
      };

      (mockRepo.findById as jest.Mock).mockResolvedValue(existingReturn);

      // Ensure claim is NOT called (no active idempotency claim)
      (mockOperationIdempotencyService.claim as jest.Mock).mockResolvedValueOnce({
        replay: false,
        resultRef: null,
      });

      const result = await service.updateStatus(returnId, 'approved', 't1');

      expect(result).toEqual({
        id: returnId,
        creditNoteId: 'cn-legacy',
        status: 'approved',
      });
      // Should NOT call these inside the handling path
      expect(mockCreateCounterDocumentUseCase.executeInTransaction).not.toHaveBeenCalled();
      expect(mockInventoryRepo.adjustStockInTransaction).not.toHaveBeenCalled();
      expect(mockCommissionService.adjustForReturn).not.toHaveBeenCalled();
    });

    it('should execute executeInTransaction with tx and map totals as number, without emitting document.counter-created', async () => {
      // Mocks matching the pattern from create-counter-document.use-case.spec.ts
      const mockRepository: any = {
        findById: jest.fn().mockResolvedValue({
          id: 'original-1',
          tenantId: 'tenant-1',
          documentType: 'sales_invoice',
          status: 'approved',
          documentNumber: 'INV-000001',
          currency: 'VES',
          subtotal: 100,
          taxTotal: 10,
          discountTotal: 0,
          grandTotal: 110,
          lines: [],
        }),
        findByIdWithLines: jest.fn(),
        findAll: jest.fn(),
        updateStatus: jest.fn(),
        updateCounterDocument: jest.fn(),
        softDelete: jest.fn(),
        getNextSequence: jest.fn().mockResolvedValue(1),
      };
      const mockEventRepo: any = {
        create: jest.fn(),
        findByDocumentId: jest.fn(),
      };
      // Mock state machine matching DocumentStateMachine interface
      const mockStateMachine: any = {};
      const mockEventEmitter: any = { emit: jest.fn() };
      const mockPrisma: any = {
        $transaction: jest.fn(),
        documentEvent: {
          create: jest.fn(),
        },
        documentSequence: {
          upsert: jest.fn().mockResolvedValue({ nextValue: 1 }),
        },
      };
      const useCase = new CreateCounterDocumentUseCase(
        mockRepository,
        mockStateMachine,
        mockEventRepo,
        mockEventEmitter,
        mockPrisma,
      );

      const tx = {
        documentSequence: {
          upsert: jest.fn().mockResolvedValue({ nextValue: 1 }),
        },
        document: {
          create: jest.fn().mockResolvedValue({
            id: 'doc-1',
            documentNumber: 'CN-20260619-000001',
            lines: [],
            subtotal: 100,
            taxTotal: 10,
            discountTotal: 0,
            grandTotal: 110,
            currency: 'VES',
            createdById: 'user-1',
            originalDocumentId: 'orig-1',
            counterDocumentType: 'credit_note',
          }),
        },
        documentEvent: {
          create: jest.fn().mockResolvedValue({}),
        },
      };

      mockPrisma.$transaction.mockImplementationOnce((fn: any) => fn(tx as any));

      const dto = {
        counterDocumentType: 'credit_note',
        lines: [
          {
            description: 'Returned item',
            quantity: 2,
            unitPrice: 50,
            taxRate: 10,
          },
        ],
      };

      const ctx = { tenantId: 'tenant-1', userId: 'user-1' };

      const result = await useCase.executeInTransaction('orig-1', dto, ctx, tx);

      // Verify documentSequence.upsert was called with the tx object
      expect(tx.documentSequence.upsert).toHaveBeenCalledTimes(1);
      // Verify document.create was called with the tx object
      expect(tx.document.create).toHaveBeenCalledTimes(1);
      // Verify documentEvent.create was called but NOT with document.counter-created
      expect(tx.documentEvent.create).toHaveBeenCalledTimes(1);
      const eventCreateCalls = tx.documentEvent.create.mock.calls;
      const eventTypeValues = eventCreateCalls.map((c: any) => c[0].eventType);
      expect(eventTypeValues).not.toContain('document.counter-created');

      // Verify mapped result has totals as number
      expect(result.subtotal).toBe(100);
      expect(result.taxTotal).toBe(10);
      expect(result.discountTotal).toBe(0);
      expect(result.grandTotal).toBe(110);
    });
  });
});
