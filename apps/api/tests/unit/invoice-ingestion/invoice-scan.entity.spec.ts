import {
  InvoiceScan,
  InvoiceScanData,
} from '../../../src/modules/invoice-ingestion/domain/invoice-scan.entity';

function buildScan(overrides: Partial<InvoiceScanData> = {}): InvoiceScan {
  return new InvoiceScan({
    id: 'scan-1',
    tenantId: 'tenant-1',
    fileId: 'file-1',
    status: 'PENDING',
    sourceType: 'INVOICE',
    provider: null,
    model: null,
    rawExtraction: null,
    normalizedDraft: null,
    confidence: null,
    error: null,
    dedupeKey: 'invoice-scan:abc',
    appliedDocumentId: null,
    createdById: 'user-1',
    createdAt: new Date('2026-12-21T10:00:00Z'),
    updatedAt: new Date('2026-12-21T10:00:00Z'),
    ...overrides,
  });
}

describe('InvoiceScan', () => {
  it('is only ready for review when status is READY_FOR_REVIEW', () => {
    expect(buildScan({ status: 'READY_FOR_REVIEW' }).isReadyForReview()).toBe(true);
    expect(buildScan({ status: 'PROCESSING' }).isReadyForReview()).toBe(false);
  });

  it('can only be applied from READY_FOR_REVIEW', () => {
    expect(buildScan({ status: 'READY_FOR_REVIEW' }).canApply()).toBe(true);
    expect(buildScan({ status: 'PENDING' }).canApply()).toBe(false);
    expect(buildScan({ status: 'APPLIED' }).canApply()).toBe(false);
    expect(buildScan({ status: 'FAILED' }).canApply()).toBe(false);
  });

  it('can be discarded only from READY_FOR_REVIEW or FAILED', () => {
    expect(buildScan({ status: 'READY_FOR_REVIEW' }).canDiscard()).toBe(true);
    expect(buildScan({ status: 'FAILED' }).canDiscard()).toBe(true);
    expect(buildScan({ status: 'PROCESSING' }).canDiscard()).toBe(false);
    expect(buildScan({ status: 'APPLIED' }).canDiscard()).toBe(false);
  });

  it('serializes without leaking tenant or file internals', () => {
    const json = buildScan({ status: 'READY_FOR_REVIEW', confidence: 0.87 }).toJSON();
    expect(json).toMatchObject({ id: 'scan-1', status: 'READY_FOR_REVIEW', confidence: 0.87 });
    expect(json).not.toHaveProperty('tenantId');
    expect(json).not.toHaveProperty('fileId');
    expect(json).not.toHaveProperty('dedupeKey');
  });
});
