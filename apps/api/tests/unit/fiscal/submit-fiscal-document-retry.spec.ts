import { SubmitFiscalDocumentUseCase } from '@/modules/fiscal/application/submit-fiscal-document.use-case';
import { FiscalStatus } from '@/modules/fiscal/domain/fiscal-state-machine';
import { FiscalSubmissionError } from '@/modules/fiscal/domain/fiscal-error-classification';

describe('SubmitFiscalDocumentUseCase retry classification', () => {
  it('marks transient driver failure as retryable_failed', async () => {
    const record = {
      id: 'f1',
      tenantId: 't1',
      documentId: 'd1',
      driverKey: 'co_dian',
      status: FiscalStatus.DRAFT,
      attempt: 0,
      idempotencyKey: 'i1',
      canonicalHash: 'h',
      canonicalPayload: {} as any,
    };
    const repo = {
      findById: jest.fn().mockResolvedValue(record),
      claimForSigning: jest.fn().mockResolvedValue(true),
      completeSubmission: jest
        .fn()
        .mockImplementation(async (u) => ({ ...record, ...u.result, status: u.nextStatus })),
    } as any;
    const drivers = {
      get: () => ({
        submit: jest.fn().mockRejectedValue(new FiscalSubmissionError('timeout', 'TRANSIENT')),
      }),
    } as any;

    const result = await new SubmitFiscalDocumentUseCase(repo, drivers).execute({
      fiscalDocumentId: 'f1',
      tenantId: 't1',
    });
    expect(result.status).toBe(FiscalStatus.FAILED);
    expect(repo.completeSubmission).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'fiscal.document.retryable_failed' }),
    );
  });
});
