import { Job } from 'bullmq';

import {
  AiCapabilityUnsupportedError,
  AiInvalidChatInputError,
  AiNotConfiguredError,
  AiProviderError,
} from '../../../src/core/ai-providers/domain/ai-errors';
import {
  InvoiceScan,
  InvoiceScanData,
} from '../../../src/modules/invoice-ingestion/domain/invoice-scan.entity';
import { InvoiceScanProcessor } from '../../../src/modules/invoice-ingestion/jobs/invoice-scan.processor';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';
const SCAN_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7d';
const FILE_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7e';

const makeScanData = (overrides: Partial<InvoiceScanData> = {}): InvoiceScanData => ({
  id: SCAN_ID,
  tenantId: TENANT_ID,
  fileId: FILE_ID,
  status: 'PENDING',
  sourceType: 'INVOICE',
  provider: null,
  model: null,
  rawExtraction: null,
  normalizedDraft: null,
  confidence: null,
  error: null,
  dedupeKey: 'dedupe',
  appliedDocumentId: null,
  createdById: '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7f',
  createdAt: new Date('2026-12-25T00:00:00Z'),
  updatedAt: new Date('2026-12-25T00:00:00Z'),
  ...overrides,
});

const EXTRACTION = {
  fields: { supplier: { name: 'ACME' } },
  confidence: 0.9,
  provider: 'openai-compatible',
  model: 'test-model',
};

interface Harness {
  processor: InvoiceScanProcessor;
  scans: { findById: jest.Mock; update: jest.Mock };
  files: { findById: jest.Mock };
  storage: { download: jest.Mock };
  vision: { extract: jest.Mock };
  normalization: { normalize: jest.Mock };
  notifications: { record: jest.Mock };
  gateway: { emitToTenant: jest.Mock };
}

const makeHarness = (scanData: InvoiceScanData = makeScanData()): Harness => {
  const scans = {
    findById: jest.fn().mockResolvedValue(new InvoiceScan(scanData)),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const files = {
    findById: jest.fn().mockResolvedValue({
      storageKey: 'scans/file.pdf',
      mimeType: 'application/pdf',
      originalName: 'factura.pdf',
    }),
  };
  const storage = { download: jest.fn().mockResolvedValue(Buffer.from('%PDF')) };
  const vision = { extract: jest.fn().mockResolvedValue(EXTRACTION) };
  const normalization = { normalize: jest.fn().mockResolvedValue({ supplier: {} }) };
  const notifications = { record: jest.fn().mockResolvedValue(undefined) };
  const gateway = { emitToTenant: jest.fn() };

  const processor = new InvoiceScanProcessor(
    scans as unknown as never,
    files as unknown as never,
    storage as unknown as never,
    vision as unknown as never,
    normalization as unknown as never,
    notifications as unknown as never,
    gateway as unknown as never,
  );

  return { processor, scans, files, storage, vision, normalization, notifications, gateway };
};

const makeJob = (attempts = 1, attemptsMade = 0): Job<{ scanId: string; tenantId: string }> =>
  ({
    data: { scanId: SCAN_ID, tenantId: TENANT_ID },
    opts: { attempts },
    attemptsMade,
  }) as unknown as Job<{ scanId: string; tenantId: string }>;

describe('InvoiceScanProcessor', () => {
  it('passes tenantId and scan sourceType to the vision extraction', async () => {
    const h = makeHarness(makeScanData({ sourceType: 'RECEIPT' }));

    await h.processor.process(makeJob());

    expect(h.vision.extract).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: TENANT_ID,
        sourceType: 'RECEIPT',
        mimeType: 'application/pdf',
        filename: 'factura.pdf',
      }),
    );
    expect(h.scans.update).toHaveBeenCalledWith(
      TENANT_ID,
      SCAN_ID,
      expect.objectContaining({ status: 'READY_FOR_REVIEW' }),
    );
  });

  it.each(['READY_FOR_REVIEW', 'APPLIED', 'DISCARDED', 'FAILED'] as const)(
    'skips terminal state %s without touching repositories',
    async (status) => {
      const h = makeHarness(makeScanData({ status }));

      await h.processor.process(makeJob());

      expect(h.scans.update).not.toHaveBeenCalled();
      expect(h.vision.extract).not.toHaveBeenCalled();
      expect(h.notifications.record).not.toHaveBeenCalled();
    },
  );

  it('allows a PROCESSING scan (crash recovery) to transition back to PROCESSING', async () => {
    const h = makeHarness(makeScanData({ status: 'PROCESSING' }));

    await h.processor.process(makeJob());

    expect(h.scans.update).toHaveBeenCalledWith(
      TENANT_ID,
      SCAN_ID,
      expect.objectContaining({ status: 'PROCESSING', error: null }),
    );
  });

  it.each([
    [new AiNotConfiguredError(), 'not configured'],
    [new AiCapabilityUnsupportedError('openai-compatible', 'vision', TENANT_ID), 'capability'],
    [new AiInvalidChatInputError('file too large'), 'invalid input'],
  ])('marks FAILED immediately for non-retryable %s (no rethrow)', async (error) => {
    const h = makeHarness();
    h.vision.extract.mockRejectedValue(error);

    await expect(h.processor.process(makeJob(3, 0))).resolves.toBeUndefined();

    expect(h.scans.update).toHaveBeenLastCalledWith(
      TENANT_ID,
      SCAN_ID,
      expect.objectContaining({ status: 'FAILED' }),
    );
    expect(h.scans.update).not.toHaveBeenCalledWith(
      TENANT_ID,
      SCAN_ID,
      expect.objectContaining({ status: 'PENDING' }),
    );
    expect(h.notifications.record).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: SCAN_ID }),
    );
    expect(h.gateway.emitToTenant).toHaveBeenCalledWith(TENANT_ID, 'invoice-scan.failed', {
      scanId: SCAN_ID,
    });
  });

  it('requeues non-final attempts for retryable provider errors', async () => {
    const h = makeHarness();
    h.vision.extract.mockRejectedValue(new AiProviderError('upstream vision call failed'));

    await expect(h.processor.process(makeJob(3, 0))).rejects.toBeInstanceOf(AiProviderError);

    expect(h.scans.update).toHaveBeenLastCalledWith(TENANT_ID, SCAN_ID, {
      status: 'PENDING',
    });
    expect(h.notifications.record).not.toHaveBeenCalled();
  });

  it('marks FAILED on the final attempt for retryable errors', async () => {
    const h = makeHarness();
    h.vision.extract.mockRejectedValue(new AiProviderError('upstream vision call failed'));

    await expect(h.processor.process(makeJob(3, 2))).rejects.toBeInstanceOf(AiProviderError);

    expect(h.scans.update).toHaveBeenLastCalledWith(
      TENANT_ID,
      SCAN_ID,
      expect.objectContaining({ status: 'FAILED', error: 'upstream vision call failed' }),
    );
  });

  it('sanitizes credential-looking tokens and truncates stored errors', async () => {
    const h = makeHarness();
    h.vision.extract.mockRejectedValue(
      new AiProviderError(`Bearer sk-abcdef1234567890 failed with ${'x'.repeat(1200)}`),
    );

    await expect(h.processor.process(makeJob(1, 0))).rejects.toBeInstanceOf(AiProviderError);

    const stored = h.scans.update.mock.calls.at(-1)?.[2] as { status: string; error: string };
    expect(stored.status).toBe('FAILED');
    expect(stored.error).toContain('[redacted]');
    expect(stored.error).not.toContain('sk-abcdef');
    expect(stored.error.length).toBeLessThanOrEqual(500);
  });
});
