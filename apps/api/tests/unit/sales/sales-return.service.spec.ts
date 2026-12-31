import { NotFoundException, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { CommissionService } from '../../../src/modules/sales/application/commission.service';
import { SalesReturnService } from '../../../src/modules/sales/application/sales-return.service';
import { SalesReturnRepository } from '../../../src/modules/sales/domain/sales-return.repository.interface';

describe('SalesReturnService', () => {
  let service: SalesReturnService;
  const mockRepo: SalesReturnRepository = {
    create: jest.fn(),
    findByTenant: jest.fn(),
    findById: jest.fn(),
    updateStatus: jest.fn(),
    delete: jest.fn(),
  };
  const tenantId = 't1';

  const mockEventEmitter: Partial<EventEmitter2> = { emit: jest.fn() };
  const mockCommissionService: Partial<CommissionService> = { adjustForReturn: jest.fn() };

  const mockPrisma = {
    $transaction: async (fn: any) => {
      const result = await fn({
        salesReturn: {
          update: jest.fn().mockResolvedValue({ creditNoteId: 'cn-1', status: 'approved' }),
          findUnique: jest.fn().mockResolvedValue({
            id: 'ret-1',
            lines: [],
            invoiceId: 'inv-1',
            total: 110,
            tenantId: 't1',
            productCondition: 'saleable',
          }),
        },
        document: {
          create: jest.fn().mockResolvedValue({
            id: 'cn-1',
            lines: [],
            subtotal: 100,
            taxTotal: 10,
            discountTotal: 5,
            grandTotal: 110,
          }),
        },
        inventoryRepo: { adjustStockInTransaction: jest.fn() },
        commissionService: { adjustForReturn: jest.fn() },
      });
      return result;
    },
  };

  const mockOperationIdempotencyService = {
    claim: jest.fn().mockResolvedValue({ replay: false, resultRef: null }),
    release: jest.fn(),
    complete: jest.fn(),
  };

  const mockCreateCounterDocumentUseCase = {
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

  const mockInventoryRepo = {
    adjustStockInTransaction: jest.fn(),
  };

  beforeEach(() => {
    service = new SalesReturnService(
      mockRepo,
      mockEventEmitter as EventEmitter2,
      mockCommissionService as CommissionService,
      mockPrisma as any,
      mockCreateCounterDocumentUseCase as any,
      mockOperationIdempotencyService as any,
      mockInventoryRepo as any,
    );
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create a return with valid data', async () => {
      const dto = {
        tenantId: 't1',
        invoiceId: 'inv-1',
        reason: 'Damaged goods',
        subtotal: 100,
        taxAmount: 10,
        total: 110,
      };
      (mockRepo.create as jest.Mock).mockResolvedValue({
        id: 'ret-1',
        ...dto,
        status: 'draft',
        returnedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.create(dto);

      expect(mockRepo.create).toHaveBeenCalledWith(dto);
      expect(result.id).toBe('ret-1');
    });

    it('should reject negative total', async () => {
      const dto = {
        tenantId: 't1',
        invoiceId: 'inv-1',
        reason: 'test',
        subtotal: 0,
        taxAmount: 0,
        total: -10,
      };
      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
      expect(mockRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('should return returns for tenant', async () => {
      (mockRepo.findByTenant as jest.Mock).mockResolvedValue([{ id: 'ret-1' }]);
      const result = await service.findAll('t1');
      expect(mockRepo.findByTenant).toHaveBeenCalledWith('t1');
      expect(result).toHaveLength(1);
    });
  });

  describe('findById', () => {
    it('should return return when found', async () => {
      (mockRepo.findById as jest.Mock).mockResolvedValue({ id: 'ret-1' });
      const result = await service.findById('ret-1', tenantId);
      expect(result.id).toBe('ret-1');
    });

    it('should throw NotFoundException when not found', async () => {
      (mockRepo.findById as jest.Mock).mockResolvedValue(null);
      await expect(service.findById('nonexistent', tenantId)).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateStatus', () => {
    it('should approve the return, adjust commissions and emit the return event', async () => {
      const lines = [{ productId: 'prod-1', warehouseId: 'wh-1', quantity: 2 }];
      const existingReturn = {
        id: 'ret-1',
        status: 'draft',
        tenantId: 't1',
        invoiceId: 'inv-1',
        total: 110,
        userId: 'user-1',
        lines,
        productCondition: 'saleable',
        resolution: 'refund_cash',
        cashRegisterId: 'reg-1',
      };
      (mockRepo.findById as jest.Mock).mockResolvedValue(existingReturn);
      (mockRepo.updateStatus as jest.Mock).mockResolvedValue({
        ...existingReturn,
        status: 'approved',
      });
      const result = await service.updateStatus('ret-1', 'approved', tenantId);
      expect(result.status).toBe('approved');
      expect(mockCommissionService.adjustForReturn).toHaveBeenCalledTimes(1);
      expect(mockCommissionService.adjustForReturn).toHaveBeenCalledWith(
        'inv-1',
        110,
        expect.anything(),
      );
      expect(mockEventEmitter.emit).toHaveBeenCalledTimes(1);
      expect(mockEventEmitter.emit).toHaveBeenCalledWith('document.returned', {
        eventType: 'document.returned',
        tenantId: 't1',
        documentId: 'ret-1',
        documentType: 'sales_return',
        timestamp: expect.any(String),
        triggeredBy: 'user-1',
        metadata: {
          operationId: 'ret-1',
          invoiceId: 'inv-1',
          lines: lines.map((line, index) => ({ ...line, lineId: String(index) })),
          productCondition: 'saleable',
          resolution: 'refund_cash',
          cashRegisterId: 'reg-1',
          amount: 110,
          creditNoteId: 'cn-1',
          inventoryApplied: true,
        },
      });
    });

    it('does not emit or adjust commission when approval is replayed', async () => {
      const existingReturn = {
        id: 'ret-1',
        status: 'approved',
        tenantId: 't1',
        invoiceId: 'inv-1',
        total: 110,
        userId: 'user-1',
        lines: [],
        productCondition: 'saleable',
      };
      (mockRepo.findById as jest.Mock).mockResolvedValue(existingReturn);
      (mockOperationIdempotencyService.claim as jest.Mock).mockResolvedValueOnce({
        replay: true,
        resultRef: JSON.stringify({ creditNoteId: 'cn-1', status: 'approved' }),
      });

      await service.updateStatus('ret-1', 'approved', tenantId);

      expect(mockCommissionService.adjustForReturn).not.toHaveBeenCalled();
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
    });

    it('does not emit stock on completion after approval', async () => {
      const existingReturn = {
        id: 'ret-1',
        status: 'approved',
        tenantId: 't1',
        invoiceId: 'inv-1',
        total: 110,
        userId: 'user-1',
        lines: [],
        productCondition: 'saleable',
      };
      (mockRepo.findById as jest.Mock).mockResolvedValue(existingReturn);
      (mockRepo.updateStatus as jest.Mock).mockResolvedValue({
        ...existingReturn,
        status: 'completed',
      });

      await service.updateStatus('ret-1', 'completed', tenantId);

      expect(mockCommissionService.adjustForReturn).not.toHaveBeenCalled();
      expect(mockEventEmitter.emit).not.toHaveBeenCalled();
    });

    it('includes stable line identity for idempotent stock returns', async () => {
      const lines = [{ productId: 'prod-1', warehouseId: 'wh-1', quantity: 1 }];
      const existingReturn = {
        id: 'ret-1',
        status: 'draft',
        tenantId: 't1',
        invoiceId: 'inv-1',
        total: 0,
        userId: 'user-1',
        lines,
        productCondition: 'saleable',
      };
      (mockRepo.findById as jest.Mock).mockResolvedValue(existingReturn);
      (mockRepo.updateStatus as jest.Mock).mockResolvedValue({
        ...existingReturn,
        status: 'approved',
      });

      await service.updateStatus('ret-1', 'approved', tenantId);

      expect(mockEventEmitter.emit).toHaveBeenCalledWith(
        'document.returned',
        expect.objectContaining({
          metadata: expect.objectContaining({
            operationId: 'ret-1',
            lines: expect.objectContaining([
              expect.objectContaining({ lineId: '0', productId: 'prod-1', quantity: 1 }),
            ]),
          }),
        }),
      );
    });

    it('should throw when return not found', async () => {
      (mockRepo.findById as jest.Mock).mockResolvedValue(null);
      await expect(service.updateStatus('nonexistent', 'approved', tenantId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('delete', () => {
    it('should delete when return exists', async () => {
      (mockRepo.findById as jest.Mock).mockResolvedValue({ id: 'ret-1' });
      await service.delete('ret-1', tenantId);
      expect(mockRepo.delete).toHaveBeenCalledWith('ret-1', tenantId);
    });

    it('should throw when return not found', async () => {
      (mockRepo.findById as jest.Mock).mockResolvedValue(null);
      await expect(service.delete('nonexistent', tenantId)).rejects.toThrow(NotFoundException);
    });
  });
});
