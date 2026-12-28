import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';

import { DiscardInvoiceScanUseCase } from '../../../src/modules/invoice-ingestion/application/discard-invoice-scan.use-case';
import {
  InvoiceScan,
  InvoiceScanData,
} from '../../../src/modules/invoice-ingestion/domain/invoice-scan.entity';

const TENANT_ID = 'tenant-1';
const OTHER_TENANT_ID = 'tenant-2';

const makeScanData = (overrides: Partial<InvoiceScanData> = {}): InvoiceScanData => ({
  id: 'scan-1',
  tenantId: TENANT_ID,
  fileId: 'file-1',
  status: 'READY_FOR_REVIEW',
  sourceType: 'INVOICE',
  provider: 'openai-compatible',
  model: 'test-model',
  rawExtraction: null,
  normalizedDraft: null,
  confidence: 0.9,
  error: null,
  dedupeKey: 'invoice-scan:abc',
  appliedDocumentId: null,
  createdById: 'user-1',
  createdAt: new Date('2026-12-25T00:00:00Z'),
  updatedAt: new Date('2026-12-25T00:00:00Z'),
  ...overrides,
});

describe('DiscardInvoiceScanUseCase', () => {
  let scans: { findById: jest.Mock; update: jest.Mock };
  let useCase: DiscardInvoiceScanUseCase;

  beforeEach(() => {
    scans = {
      findById: jest.fn(),
      update: jest.fn().mockImplementation(async (tenantId, id, data) => {
        return new InvoiceScan({
          ...makeScanData({ id }),
          tenantId,
          ...data,
        });
      }),
    };
    useCase = new DiscardInvoiceScanUseCase(scans as unknown as never);
  });

  it('throws when the scan does not exist', async () => {
    scans.findById.mockResolvedValue(null);

    await expect(useCase.execute(TENANT_ID, 'scan-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(scans.update).not.toHaveBeenCalled();
  });

  it('discards a scan that is ready for review', async () => {
    scans.findById.mockResolvedValue(new InvoiceScan(makeScanData()));

    const scan = await useCase.execute(TENANT_ID, 'scan-1');

    expect(scans.findById).toHaveBeenCalledWith(TENANT_ID, 'scan-1');
    expect(scans.update).toHaveBeenCalledWith(TENANT_ID, 'scan-1', { status: 'DISCARDED' });
    expect(scan.data.status).toBe('DISCARDED');
  });

  it('discards a failed scan (recovery path)', async () => {
    scans.findById.mockResolvedValue(
      new InvoiceScan(makeScanData({ status: 'FAILED', error: 'AI is not configured' })),
    );

    const scan = await useCase.execute(TENANT_ID, 'scan-1');

    expect(scan.data.status).toBe('DISCARDED');
  });

  it.each(['PENDING', 'PROCESSING', 'APPLIED', 'DISCARDED'] as const)(
    'refuses to discard a scan in status %s',
    async (status) => {
      scans.findById.mockResolvedValue(new InvoiceScan(makeScanData({ status })));

      await expect(useCase.execute(TENANT_ID, 'scan-1')).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      expect(scans.update).not.toHaveBeenCalled();
    },
  );

  it('is tenant-scoped: another tenant cannot discard the scan', async () => {
    // The repository scopes by (tenantId, id): an unknown pair resolves to null.
    scans.findById.mockImplementation(async (tenantId) =>
      tenantId === TENANT_ID ? new InvoiceScan(makeScanData()) : null,
    );

    await expect(useCase.execute(OTHER_TENANT_ID, 'scan-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(scans.findById).toHaveBeenCalledWith(OTHER_TENANT_ID, 'scan-1');
    expect(scans.update).not.toHaveBeenCalled();
  });
});
