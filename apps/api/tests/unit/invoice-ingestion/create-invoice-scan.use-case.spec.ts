import { BadRequestException } from '@nestjs/common';

import { CreateInvoiceScanUseCase } from '../../../src/modules/invoice-ingestion/application/create-invoice-scan.use-case';

describe('CreateInvoiceScanUseCase', () => {
  let scans: any;
  let files: any;
  let storage: any;
  let queue: any;
  let useCase: CreateInvoiceScanUseCase;

  const pdf = {
    originalName: 'factura.pdf',
    mimeType: 'application/pdf',
    size: 4,
    buffer: Buffer.from('%PDF'),
  };

  beforeEach(() => {
    scans = {
      findByDedupeKey: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (input) => ({
        data: { id: 'scan-1', ...input },
        toJSON: () => ({ id: 'scan-1' }),
      })),
      update: jest.fn(),
    };
    files = { create: jest.fn().mockResolvedValue({ id: 'file-1' }) };
    storage = { upload: jest.fn().mockResolvedValue(undefined) };
    queue = { add: jest.fn().mockResolvedValue(undefined) };

    useCase = new CreateInvoiceScanUseCase(scans, files, storage, queue);
  });

  it('stores the file, creates the scan and enqueues extraction', async () => {
    const scan = await useCase.execute({
      tenantId: 'tenant-1',
      userId: 'user-1',
      file: pdf,
    });

    expect(storage.upload).toHaveBeenCalledWith(
      'tenant-1',
      expect.stringMatching(/^scans\/tenant-1\/.+\.pdf$/),
      pdf.buffer,
      { 'Content-Type': 'application/pdf' },
    );
    expect(files.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        originalName: 'factura.pdf',
        mimeType: 'application/pdf',
        sizeBytes: BigInt(4),
        uploadedById: 'user-1',
      }),
    );
    expect(scans.create).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'tenant-1', fileId: 'file-1', sourceType: 'INVOICE' }),
    );
    expect(queue.add).toHaveBeenCalledWith(
      'scan',
      { scanId: 'scan-1', tenantId: 'tenant-1' },
      expect.objectContaining({ jobId: 'invoice-scan-scan-1', attempts: 3 }),
    );
    expect(scan.data.id).toBe('scan-1');
  });

  it('rejects unsupported mime types before touching storage', async () => {
    await expect(
      useCase.execute({
        tenantId: 'tenant-1',
        userId: 'user-1',
        file: { ...pdf, mimeType: 'text/plain' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(storage.upload).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('rejects files larger than 10 MB', async () => {
    await expect(
      useCase.execute({
        tenantId: 'tenant-1',
        userId: 'user-1',
        file: { ...pdf, size: 10 * 1024 * 1024 + 1 },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('returns the existing scan when the same content was already uploaded', async () => {
    const existing = { data: { id: 'scan-existing' }, toJSON: () => ({ id: 'scan-existing' }) };
    scans.findByDedupeKey.mockResolvedValue(existing);

    const result = await useCase.execute({ tenantId: 'tenant-1', userId: 'user-1', file: pdf });

    expect(result).toBe(existing);
    expect(storage.upload).not.toHaveBeenCalled();
    expect(files.create).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('marks the scan as failed when enqueueing throws', async () => {
    queue.add.mockRejectedValue(new Error('redis down'));

    await expect(
      useCase.execute({ tenantId: 'tenant-1', userId: 'user-1', file: pdf }),
    ).rejects.toThrow('redis down');

    expect(scans.update).toHaveBeenCalledWith('tenant-1', 'scan-1', {
      status: 'FAILED',
      error: 'redis down',
    });
  });
});
