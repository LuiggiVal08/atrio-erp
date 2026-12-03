import { PrismaFiscalDocumentRepository } from '@/modules/fiscal/infrastructure/prisma-fiscal-document.repository';
import { FiscalStatus } from '@/modules/fiscal/domain/fiscal-state-machine';
import type { FiscalSubmissionUpdate } from '@/modules/fiscal/domain/fiscal-document.repository.interface';

const record = {
  id: 'fiscal-1',
  tenantId: 'tenant-1',
  documentId: 'document-1',
  driverKey: 'co_dian',
  status: 'AUTHORIZED',
  canonicalPayload: { schemaVersion: 1 },
  canonicalHash: 'a'.repeat(64),
  schemaVersion: 1,
  idempotencyKey: 'operation-1',
  operationId: 'operation-1',
  attempt: 1,
  fiscalNumber: null,
  cufe: 'CUFE-1',
  controlNumber: null,
  qrPayload: null,
  metadata: null,
  lastError: null,
};

const update: FiscalSubmissionUpdate = {
  fiscalDocumentId: record.id,
  tenantId: record.tenantId,
  expectedStatus: FiscalStatus.SIGNING,
  nextStatus: FiscalStatus.AUTHORIZED,
  intermediateStatus: FiscalStatus.SUBMITTED,
  attempt: 1,
  result: { cufe: 'CUFE-1' },
  artifacts: [
    {
      kind: 'DIAN_RESPONSE',
      content: '<xml/>',
      checksumSha256: 'b'.repeat(64),
    },
  ],
  eventType: 'fiscal.document.authorized',
  actorId: 'user-1',
};

describe('PrismaFiscalDocumentRepository', () => {
  it('writes the intermediate and final statuses, artifact and outbox event in one transaction', async () => {
    const tx = {
      fiscalDocument: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue(record),
      },
      fiscalArtifact: { upsert: jest.fn().mockResolvedValue({}) },
      salesInvoice: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      outboxEvent: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const prisma = { $transaction: jest.fn((cb) => cb(tx)) };
    const repository = new PrismaFiscalDocumentRepository(prisma as never);

    await expect(repository.completeSubmission(update)).resolves.toMatchObject({
      status: 'AUTHORIZED',
      cufe: 'CUFE-1',
    });

    expect(tx.fiscalDocument.updateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ data: expect.objectContaining({ status: 'SUBMITTED' }) }),
    );
    expect(tx.fiscalDocument.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ data: expect.objectContaining({ status: 'AUTHORIZED' }) }),
    );
    expect(tx.fiscalArtifact.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ kind: 'DIAN_RESPONSE', content: '<xml/>' }),
      }),
    );
    expect(tx.salesInvoice.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { documentId: record.documentId },
        data: expect.objectContaining({ fiscalStatus: 'posted', cufe: 'CUFE-1' }),
      }),
    );
    expect(tx.outboxEvent.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { dedupeKey: `fiscal.document.authorized:${record.id}:1` },
      }),
    );
  });

  it('does not claim a document when the expected status does not match', async () => {
    const prisma = {
      fiscalDocument: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    const repository = new PrismaFiscalDocumentRepository(prisma as never);

    await expect(
      repository.claimForSigning(record.id, FiscalStatus.DRAFT, 1),
    ).resolves.toBe(false);
  });
});
