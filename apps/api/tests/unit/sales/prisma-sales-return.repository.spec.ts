import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { SalesReturn } from '../../../src/modules/sales/domain/sales-return.entity';
import { PrismaSalesReturnRepository } from '../../../src/modules/sales/infrastructure/prisma-sales-return.repository';

interface PrismaMock {
  salesReturn: {
    findUnique: jest.Mock;
    findFirst: jest.Mock;
    update: jest.Mock;
    create: jest.Mock;
    updateMany: jest.Mock;
  };
}

const makePrismaMock = (): PrismaMock => ({
  salesReturn: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
  },
});

describe('PrismaSalesReturnRepository', () => {
  let repository: PrismaSalesReturnRepository;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = makePrismaMock();
    repository = new PrismaSalesReturnRepository(prisma as unknown as PrismaService);
    jest.clearAllMocks();
  });

  describe('findById', () => {
    it('includes tenantId and deletedAt: null in where when tenantId is provided', async () => {
      prisma.salesReturn.findUnique.mockResolvedValue({
        id: 'r1',
        tenantId: 't1',
        invoiceId: 'inv-1',
        subtotal: new Prisma.Decimal(100),
        taxAmount: new Prisma.Decimal(10),
        total: new Prisma.Decimal(110),
        status: 'draft',
        returnedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        reason: null,
        reasonCode: null,
        productCondition: null,
        destination: null,
        resolution: null,
        warehouseId: null,
        cashRegisterId: null,
        creditNoteId: null,
        userId: null,
        lines: [],
        refundedAt: null,
      });

      const result = (await repository.findById('r1', 't1')) as SalesReturn;

      expect(prisma.salesReturn.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'r1', tenantId: 't1', deletedAt: null } }),
      );
      expect(result).toBeInstanceOf(SalesReturn);
      expect(result.id).toBe('r1');
    });

    it('uses only id and deletedAt: null in where when tenantId is not provided', async () => {
      prisma.salesReturn.findUnique.mockResolvedValue({
        id: 'r1',
        tenantId: 't1',
        invoiceId: 'inv-1',
        subtotal: new Prisma.Decimal(100),
        taxAmount: new Prisma.Decimal(10),
        total: new Prisma.Decimal(110),
        status: 'draft',
        returnedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        reason: null,
        reasonCode: null,
        productCondition: null,
        destination: null,
        resolution: null,
        warehouseId: null,
        cashRegisterId: null,
        creditNoteId: null,
        userId: null,
        lines: [],
        refundedAt: null,
      });

      const result = (await repository.findById('r1')) as SalesReturn;

      expect(prisma.salesReturn.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'r1', deletedAt: null } }),
      );
      expect(result).toBeInstanceOf(SalesReturn);
    });
  });

  describe('updateStatus', () => {
    it('calls prisma.salesReturn.update with correct where and data when tenantId is provided', async () => {
      prisma.salesReturn.update.mockResolvedValue({
        id: 'r1',
        tenantId: 't1',
        invoiceId: 'inv-1',
        subtotal: new Prisma.Decimal(100),
        taxAmount: new Prisma.Decimal(10),
        total: new Prisma.Decimal(110),
        status: 'approved',
        returnedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        reason: null,
        reasonCode: null,
        productCondition: null,
        destination: null,
        resolution: null,
        warehouseId: null,
        cashRegisterId: null,
        creditNoteId: null,
        userId: null,
        lines: [],
        refundedAt: null,
      });

      const result = await repository.updateStatus('r1', 'approved', 't1');

      expect(prisma.salesReturn.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'r1', tenantId: 't1', deletedAt: null },
          data: { status: 'approved' },
        }),
      );
      expect(result).toBeInstanceOf(SalesReturn);
      // subtotal/tax/total should be numbers, not Decimal
      expect(result.subtotal).toBe(100);
      expect(result.taxAmount).toBe(10);
      expect(result.total).toBe(110);
    });

    it('rejects with NotFoundException when Prisma P2025 error occurs', async () => {
      const p2025Error = new Error('Record to update not found');
      (p2025Error as any).code = 'P2025';
      prisma.salesReturn.update.mockRejectedValue(p2025Error);

      await expect(repository.updateStatus('r1', 'approved', 't1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('uses only id and deletedAt: null in where when tenantId is not provided', async () => {
      prisma.salesReturn.update.mockResolvedValue({
        id: 'r1',
        tenantId: 't1',
        invoiceId: 'inv-1',
        subtotal: new Prisma.Decimal(100),
        taxAmount: new Prisma.Decimal(10),
        total: new Prisma.Decimal(110),
        status: 'approved',
        returnedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        reason: null,
        reasonCode: null,
        productCondition: null,
        destination: null,
        resolution: null,
        warehouseId: null,
        cashRegisterId: null,
        creditNoteId: null,
        userId: null,
        lines: [],
        refundedAt: null,
      });

      const result = await repository.updateStatus('r1', 'approved');

      expect(prisma.salesReturn.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'r1', deletedAt: null },
          data: { status: 'approved' },
        }),
      );
      expect(result).toBeInstanceOf(SalesReturn);
      expect(result.subtotal).toBe(100);
      expect(result.taxAmount).toBe(10);
      expect(result.total).toBe(110);
    });
  });

  describe('delete', () => {
    it('uses where with id and deletedAt: null (and tenantId if provided) when deleting', async () => {
      await repository.delete('r1');

      expect(prisma.salesReturn.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'r1', deletedAt: null },
          data: { deletedAt: expect.any(Date) },
        }),
      );
    });

    it('includes tenantId in where when provided, and sets deletedAt', async () => {
      await repository.delete('r1', 't1');

      expect(prisma.salesReturn.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'r1', tenantId: 't1', deletedAt: null },
          data: { deletedAt: expect.any(Date) },
        }),
      );
    });
  });
});
