import { CheckFiscalDocumentStatusUseCase } from '@/modules/fiscal/application/check-fiscal-document-status.use-case';
import { FiscalStatus } from '@/modules/fiscal/domain/fiscal-state-machine';

describe('CheckFiscalDocumentStatusUseCase', () => {
  it('moves SUBMITTED to AUTHORIZED when driver confirms trackId', async () => {
    const record = {
      id: 'f1',
      tenantId: 't1',
      documentId: 'd1',
      driverKey: 'co_dian',
      status: FiscalStatus.SUBMITTED,
      attempt: 1,
      idempotencyKey: 'i1',
      canonicalHash: 'h',
      canonicalPayload: {} as any,
      metadata: { trackId: 'TRACK-1' },
    };
    const repo = {
      findById: jest.fn().mockResolvedValue(record),
      completeSubmission: jest.fn().mockImplementation(async (u) => ({
        ...record,
        status: u.nextStatus,
        metadata: u.result.metadata,
      })),
    } as any;
    const drivers = {
      get: () => ({
        checkStatus: jest.fn().mockResolvedValue({
          status: FiscalStatus.AUTHORIZED,
          cufe: 'CUFE',
          metadata: { trackId: 'TRACK-1' },
          artifacts: [{ kind: 'DIAN_APPLICATION_RESPONSE', content: '<ok/>' }],
        }),
      }),
    } as any;

    const result = await new CheckFiscalDocumentStatusUseCase(repo, drivers).execute({
      fiscalDocumentId: 'f1',
      tenantId: 't1',
    });
    expect(result.status).toBe(FiscalStatus.AUTHORIZED);
    expect(repo.completeSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        nextStatus: FiscalStatus.AUTHORIZED,
        eventType: 'fiscal.document.authorized',
      }),
    );
  });

  it('keeps SUBMITTED when driver reports pending', async () => {
    const record = {
      id: 'f1',
      tenantId: 't1',
      documentId: 'd1',
      driverKey: 'co_dian',
      status: FiscalStatus.SUBMITTED,
      attempt: 1,
      idempotencyKey: 'i1',
      canonicalHash: 'h',
      canonicalPayload: {} as any,
      metadata: { trackId: 'TRACK-1' },
    };
    const repo = {
      findById: jest.fn().mockResolvedValue(record),
      completeSubmission: jest.fn(),
    } as any;
    const drivers = { get: () => ({ checkStatus: jest.fn().mockResolvedValue(null) }) } as any;

    const result = await new CheckFiscalDocumentStatusUseCase(repo, drivers).execute({
      fiscalDocumentId: 'f1',
      tenantId: 't1',
    });
    expect(result.status).toBe(FiscalStatus.SUBMITTED);
    expect(repo.completeSubmission).not.toHaveBeenCalled();
  });
});
