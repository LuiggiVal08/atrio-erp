import { ConflictException, NotFoundException } from '@nestjs/common';

import { SubmitFiscalDocumentUseCase } from '@/modules/fiscal/application/submit-fiscal-document.use-case';
import type { FiscalDocumentRepository } from '@/modules/fiscal/domain/fiscal-document.repository.interface';
import type { FiscalDriverRegistry } from '@/modules/fiscal/domain/fiscal-driver.interface';
import type { FiscalStatus } from '@/modules/fiscal/domain/fiscal-state-machine';

const record = {
  id: 'fiscal-1',
  tenantId: '11111111-1111-1111-1111-111111111111',
  documentId: '22222222-2222-2222-2222-222222222222',
  driverKey: 'co_dian' as const,
  status: 'DRAFT' as FiscalStatus,
  canonicalPayload: { schemaVersion: 1, documentNumber: 'INV-001' },
  canonicalHash: 'a'.repeat(64),
  schemaVersion: 1,
  idempotencyKey: 'operation-1',
  operationId: 'operation-1',
  attempt: 0,
};

const authorizedOutcome = {
  status: 'AUTHORIZED' as const,
  cufe: 'CUFE-123',
  qrPayload: 'QR-123',
  artifacts: [
    {
      kind: 'DIAN_RESPONSE',
      content: '<ApplicationResponse/>',
      checksumSha256: 'b'.repeat(64),
    },
  ],
};

describe('SubmitFiscalDocumentUseCase', () => {
  it('claims the document, calls the driver outside the transaction and persists authorization', async () => {
    const repo = {
      findById: jest.fn().mockResolvedValue(record),
      claimForSigning: jest.fn().mockResolvedValue(true),
      completeSubmission: jest.fn().mockResolvedValue({ ...record, status: 'AUTHORIZED' }),
    };
    const driver = { key: 'co_dian', submit: jest.fn().mockResolvedValue(authorizedOutcome) };
    const registry = { get: jest.fn().mockReturnValue(driver) };
    const useCase = new SubmitFiscalDocumentUseCase(
      repo as unknown as FiscalDocumentRepository,
      registry as unknown as FiscalDriverRegistry,
    );

    await useCase.execute({
      fiscalDocumentId: record.id,
      tenantId: record.tenantId,
      actorId: 'user-1',
    });

    expect(repo.claimForSigning).toHaveBeenCalledWith(record.id, 'DRAFT', 1);
    expect(driver.submit).toHaveBeenCalledWith(
      expect.objectContaining({
        fiscalDocumentId: record.id,
        idempotencyKey: 'operation-1',
        canonicalHash: record.canonicalHash,
        attempt: 1,
      }),
    );
    expect(repo.completeSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        fiscalDocumentId: record.id,
        expectedStatus: 'SIGNING',
        nextStatus: 'AUTHORIZED',
        intermediateStatus: 'SUBMITTED',
        result: expect.objectContaining({ cufe: 'CUFE-123', qrPayload: 'QR-123' }),
        artifacts: authorizedOutcome.artifacts,
        eventType: 'fiscal.document.authorized',
        actorId: 'user-1',
      }),
    );
  });

  it('records a retryable FAILED state when the driver rejects the document', async () => {
    const repo = {
      findById: jest.fn().mockResolvedValue(record),
      claimForSigning: jest.fn().mockResolvedValue(true),
      completeSubmission: jest.fn().mockResolvedValue({ ...record, status: 'FAILED' }),
    };
    const driver = {
      key: 'co_dian',
      submit: jest.fn().mockRejectedValue(new Error('DIAN rechazó la factura')),
    };
    const registry = { get: jest.fn().mockReturnValue(driver) };
    const useCase = new SubmitFiscalDocumentUseCase(
      repo as unknown as FiscalDocumentRepository,
      registry as unknown as FiscalDriverRegistry,
    );

    await expect(
      useCase.execute({ fiscalDocumentId: record.id, tenantId: record.tenantId }),
    ).resolves.toMatchObject({ status: 'FAILED' });

    expect(repo.completeSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        nextStatus: 'FAILED',
        result: expect.objectContaining({ lastError: 'DIAN rechazó la factura' }),
        eventType: 'fiscal.document.failed',
      }),
    );
  });

  it('does not call the driver when another worker already claimed the document', async () => {
    const repo = {
      findById: jest.fn().mockResolvedValue(record),
      claimForSigning: jest.fn().mockResolvedValue(false),
      completeSubmission: jest.fn(),
    };
    const driver = { key: 'co_dian', submit: jest.fn() };
    const registry = { get: jest.fn().mockReturnValue(driver) };
    const useCase = new SubmitFiscalDocumentUseCase(
      repo as unknown as FiscalDocumentRepository,
      registry as unknown as FiscalDriverRegistry,
    );

    await expect(
      useCase.execute({ fiscalDocumentId: record.id, tenantId: record.tenantId }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(driver.submit).not.toHaveBeenCalled();
    expect(repo.completeSubmission).not.toHaveBeenCalled();
  });

  it('rejects a document from another tenant', async () => {
    const repo = {
      findById: jest.fn().mockResolvedValue(record),
      claimForSigning: jest.fn(),
      completeSubmission: jest.fn(),
    };
    const useCase = new SubmitFiscalDocumentUseCase(
      repo as unknown as FiscalDocumentRepository,
      { get: jest.fn() } as unknown as FiscalDriverRegistry,
    );

    await expect(
      useCase.execute({ fiscalDocumentId: record.id, tenantId: 'other-tenant' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.claimForSigning).not.toHaveBeenCalled();
  });
});
