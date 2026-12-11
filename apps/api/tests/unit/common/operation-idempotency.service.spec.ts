import { ConflictException } from '@nestjs/common';

import { OperationIdempotencyService } from '../../../src/common/idempotency/operation-idempotency.service';

describe('OperationIdempotencyService.claim', () => {
  const key = {
    tenantId: 'tenant-1',
    operationType: 'purchase_invoice',
    operationId: 'op-1',
    payloadHash: 'abc123',
  };

  it('returns the original result when the operation is replayed', async () => {
    const prisma = {
      operationIdempotency: {
        findUnique: jest.fn().mockResolvedValue({ ...key, resultRef: 'doc-1' }),
        create: jest.fn(),
      },
    } as any;
    const service = new OperationIdempotencyService(prisma);

    await expect(service.claim(key)).resolves.toEqual({ replay: true, resultRef: 'doc-1' });
    expect(prisma.operationIdempotency.create).not.toHaveBeenCalled();
  });

  it('rejects reuse of the same operationId with a different payload', async () => {
    const prisma = {
      operationIdempotency: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ ...key, payloadHash: 'different', resultRef: 'doc-1' }),
        create: jest.fn(),
      },
    } as any;
    const service = new OperationIdempotencyService(prisma);

    await expect(service.claim(key)).rejects.toBeInstanceOf(ConflictException);
  });

  it('releases only an uncompleted claim', async () => {
    const prisma = {
      operationIdempotency: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    } as any;
    const service = new OperationIdempotencyService(prisma);

    await service.release(key);

    expect(prisma.operationIdempotency.deleteMany).toHaveBeenCalledWith({
      where: { ...key, resultRef: null },
    });
  });

  it('claims a new operationId', async () => {
    const prisma = {
      operationIdempotency: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
    } as any;
    const service = new OperationIdempotencyService(prisma);

    await expect(service.claim(key)).resolves.toEqual({ replay: false, resultRef: null });
    expect(prisma.operationIdempotency.create).toHaveBeenCalledWith({
      data: { ...key, resultRef: null },
    });
  });
});
