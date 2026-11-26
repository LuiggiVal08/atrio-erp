import { BadRequestException } from '@nestjs/common';
import { AdvancePaymentService } from '../../../src/modules/sales/application/advance-payment.service';

describe('AdvancePaymentService', () => {
  const prisma: any = {
    advancePayment: { create: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    receivable: { upsert: jest.fn() },
  };

  beforeEach(() => jest.clearAllMocks());

  it('records an advance with an idempotency key', async () => {
    prisma.advancePayment.create.mockResolvedValue({ id: 'advance-1', status: 'PENDING' });
    const service = new AdvancePaymentService(prisma);

    await expect(service.createAdvance({
      tenantId: 'tenant-1', salesOrderId: 'order-1', amount: 50, currency: 'ves', operationId: 'op-1',
    })).resolves.toMatchObject({ id: 'advance-1', status: 'PENDING' });
    expect(prisma.advancePayment.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ currency: 'VES', amount: 50, operationId: 'op-1' }),
    }));
  });

  it('rejects non-positive advances', async () => {
    const service = new AdvancePaymentService(prisma);
    await expect(service.createAdvance({
      tenantId: 'tenant-1', salesOrderId: 'order-1', amount: 0, currency: 'USD',
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('applies a pending advance to a document only once', async () => {
    prisma.advancePayment.findFirst.mockResolvedValue({ id: 'advance-1', status: 'PENDING' });
    prisma.advancePayment.update.mockResolvedValue({ id: 'advance-1', status: 'APPLIED' });
    const service = new AdvancePaymentService(prisma);

    await expect(service.applyToDocument('tenant-1', 'advance-1', 'doc-1'))
      .resolves.toMatchObject({ status: 'APPLIED' });
    expect(prisma.advancePayment.update).toHaveBeenCalledWith({
      where: { id: 'advance-1' },
      data: { status: 'APPLIED', appliedToDocumentId: 'doc-1' },
    });
  });

  it('creates a receivable with an open balance', async () => {
    prisma.receivable.upsert.mockResolvedValue({ id: 'rec-1', status: 'OPEN' });
    const service = new AdvancePaymentService(prisma);

    await service.openReceivable({
      tenantId: 'tenant-1', customerId: 'client-1', documentId: 'doc-1', amount: 100, currency: 'USD',
    });
    expect(prisma.receivable.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ balance: 100, originalAmount: 100, status: 'OPEN' }),
    }));
  });
});
