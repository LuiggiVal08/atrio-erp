import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';

import { ApplyInvoiceScanUseCase } from '../../../src/modules/invoice-ingestion/application/apply-invoice-scan.use-case';
import { InvoiceScan } from '../../../src/modules/invoice-ingestion/domain/invoice-scan.entity';

function buildScan(status: any, draft: Record<string, unknown> | null): InvoiceScan {
  return new InvoiceScan({
    id: 'scan-1',
    tenantId: 'tenant-1',
    fileId: 'file-1',
    status,
    sourceType: 'INVOICE',
    provider: 'openai-compatible',
    model: 'nemotron',
    rawExtraction: null,
    normalizedDraft: draft,
    confidence: 0.9,
    error: null,
    dedupeKey: 'invoice-scan:abc',
    appliedDocumentId: null,
    createdById: 'user-1',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

const draft = {
  supplier: { matchedPartnerId: 'partner-1', taxId: 'J-1', taxIdCountry: 'VE', taxIdType: 'RIF' },
  invoice: { invoiceNumber: 'F-001', issueDate: '2026-12-01', currency: 'VES', exchangeRate: null },
  totals: { subtotal: 100, taxAmount: 16, total: 116 },
  lines: [
    {
      description: 'Tornillo',
      quantity: 2,
      unitPrice: 50,
      taxRate: 16,
      matchedProductId: 'product-1',
      matchScore: 1,
    },
    {
      description: 'Sin match',
      quantity: 1,
      unitPrice: 10,
      taxRate: 16,
      matchedProductId: null,
      matchScore: 0,
    },
  ],
  warnings: [],
  confidence: 0.9,
};

describe('ApplyInvoiceScanUseCase', () => {
  let scans: any;
  let purchaseOrders: any;
  let prisma: any;
  let idempotency: any;
  let useCase: ApplyInvoiceScanUseCase;

  beforeEach(() => {
    scans = {
      findById: jest.fn(),
      update: jest
        .fn()
        .mockImplementation(async (tenantId, id, data) => buildScan(data.status, draft)),
    };
    purchaseOrders = { create: jest.fn().mockResolvedValue({ id: 'po-1', documentId: 'doc-1' }) };
    prisma = {
      tenant: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ baseCurrency: 'VES', defaultWarehouseId: 'wh-1' }),
      },
      warehouse: { findFirst: jest.fn().mockResolvedValue({ id: 'wh-1' }) },
      purchaseOrder: { findFirst: jest.fn(), findUnique: jest.fn() },
      product: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'product-1', primarySupplierId: 'partner-1', name: 'Tornillo' },
          ]),
      },
      productSupplier: {
        findMany: jest.fn().mockResolvedValue([{ productId: 'product-1' }]),
      },
    };
    idempotency = {
      claim: jest.fn().mockResolvedValue({ replay: false, resultRef: null }),
      release: jest.fn().mockResolvedValue(undefined),
      complete: jest.fn().mockResolvedValue(undefined),
    };
    useCase = new ApplyInvoiceScanUseCase(scans, purchaseOrders, prisma, idempotency);
  });

  it('throws when the scan does not exist', async () => {
    scans.findById.mockResolvedValue(null);
    await expect(useCase.execute('tenant-1', 'scan-1', 'user-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuses to apply a scan that is not ready for review', async () => {
    scans.findById.mockResolvedValue(buildScan('PENDING', draft));
    await expect(useCase.execute('tenant-1', 'scan-1', 'user-1')).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(purchaseOrders.create).not.toHaveBeenCalled();
  });

  it('refuses to apply when the supplier is not matched', async () => {
    scans.findById.mockResolvedValue(
      buildScan('READY_FOR_REVIEW', {
        ...draft,
        supplier: { ...draft.supplier, matchedPartnerId: null },
      }),
    );
    await expect(useCase.execute('tenant-1', 'scan-1', 'user-1')).rejects.toThrow(
      /Supplier is not matched/,
    );
  });

  it('refuses to apply when no line has a matched product', async () => {
    scans.findById.mockResolvedValue(
      buildScan('READY_FOR_REVIEW', { ...draft, lines: [draft.lines[1]] }),
    );
    await expect(useCase.execute('tenant-1', 'scan-1', 'user-1')).rejects.toThrow(
      /No lines with a matched product/,
    );
  });

  it('refuses to apply when matched product is not linked to supplier', async () => {
    scans.findById.mockResolvedValue(buildScan('READY_FOR_REVIEW', draft));
    prisma.product.findMany.mockResolvedValue([
      { id: 'product-1', primarySupplierId: 'other-supplier', name: 'Tornillo' },
    ]);
    prisma.productSupplier.findMany.mockResolvedValue([]);

    await expect(useCase.execute('tenant-1', 'scan-1', 'user-1')).rejects.toThrow(
      /not linked to the selected supplier/,
    );
    expect(purchaseOrders.create).not.toHaveBeenCalled();
    expect(idempotency.release).toHaveBeenCalled();
  });

  it('creates a draft purchase order with the matched lines and marks the scan applied', async () => {
    scans.findById.mockResolvedValue(buildScan('READY_FOR_REVIEW', draft));

    const result = await useCase.execute('tenant-1', 'scan-1', 'user-1');

    expect(purchaseOrders.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        createdById: 'user-1',
        vendorId: 'partner-1',
        currency: 'VES',
        status: 'draft',
        subtotal: 100,
        taxAmount: 16,
        total: 116,
      }),
    );
    const input = purchaseOrders.create.mock.calls[0][0];
    expect(input.lines).toHaveLength(1);
    expect(input.lines[0]).toMatchObject({
      productId: 'product-1',
      warehouseId: 'wh-1',
      quantity: 2,
      unitCost: 50,
      taxRate: 16,
      priceSource: 'MANUAL',
    });
    expect(scans.update).toHaveBeenCalledWith('tenant-1', 'scan-1', {
      status: 'APPLIED',
      appliedDocumentId: 'doc-1',
      error: null,
    });
    expect(result).toMatchObject({ purchaseOrderId: 'po-1', documentId: 'doc-1' });
  });

  it('handles replay path via idempotency claim', async () => {
    idempotency.claim.mockResolvedValue({
      replay: true,
      resultRef: JSON.stringify({
        scan: { id: 'scan-1', status: 'APPLIED' },
        purchaseOrderId: 'po-1',
        documentId: 'doc-1',
      }),
    });
    scans.findById
      .mockResolvedValueOnce(buildScan('READY_FOR_REVIEW', draft))
      .mockResolvedValueOnce(buildScan('APPLIED', draft));

    const result = await useCase.execute('tenant-1', 'scan-1', 'user-1');

    expect(purchaseOrders.create).not.toHaveBeenCalled();
    expect(idempotency.complete).not.toHaveBeenCalled();
    expect(result).toMatchObject({ purchaseOrderId: 'po-1', documentId: 'doc-1' });
  });

  it('handles crash-recovery path via idempotency claim with null resultRef', async () => {
    idempotency.claim.mockResolvedValue({
      replay: true,
      resultRef: null,
    });
    scans.findById.mockResolvedValue(buildScan('READY_FOR_REVIEW', draft));
    prisma.purchaseOrder.findFirst.mockResolvedValue({ id: 'po-1', documentId: 'doc-1' });

    const result = await useCase.execute('tenant-1', 'scan-1', 'user-1');

    expect(scans.update).toHaveBeenCalledWith('tenant-1', 'scan-1', {
      status: 'APPLIED',
      appliedDocumentId: 'doc-1',
      error: null,
    });
    expect(idempotency.complete).toHaveBeenCalled();
    expect(result).toMatchObject({ purchaseOrderId: 'po-1', documentId: 'doc-1' });
  });

  it('is idempotent for an already applied scan', async () => {
    const applied = new InvoiceScan({
      ...buildScan('APPLIED', draft).data,
      appliedDocumentId: 'doc-1',
    });
    scans.findById.mockResolvedValue(applied);
    prisma.purchaseOrder.findFirst.mockResolvedValue({ id: 'po-1', documentId: 'doc-1' });

    const result = await useCase.execute('tenant-1', 'scan-1', 'user-1');

    expect(purchaseOrders.create).not.toHaveBeenCalled();
    expect(result).toMatchObject({ purchaseOrderId: 'po-1', documentId: 'doc-1' });
  });

  it('returns replayed result when idempotency claim is a replay', async () => {
    const ready = buildScan('READY_FOR_REVIEW', draft);
    const applied = new InvoiceScan({
      ...buildScan('APPLIED', draft).data,
      appliedDocumentId: 'doc-1',
    });
    scans.findById.mockResolvedValueOnce(ready).mockResolvedValueOnce(applied);
    idempotency.claim.mockResolvedValue({
      replay: true,
      resultRef: JSON.stringify({
        scan: { id: 'scan-1', status: 'APPLIED' },
        purchaseOrderId: 'po-1',
        documentId: 'doc-1',
      }),
    });

    const result = await useCase.execute('tenant-1', 'scan-1', 'user-1');

    expect(purchaseOrders.create).not.toHaveBeenCalled();
    expect(idempotency.complete).not.toHaveBeenCalled();
    expect(result).toMatchObject({ purchaseOrderId: 'po-1', documentId: 'doc-1' });
    expect(result.scan.data.status).toBe('APPLIED');
  });

  it('recovers a crashed apply when PO exists but scan was not marked applied', async () => {
    const ready = buildScan('READY_FOR_REVIEW', draft);
    scans.findById.mockResolvedValue(ready);
    idempotency.claim.mockResolvedValue({ replay: true, resultRef: null });
    prisma.purchaseOrder.findFirst.mockResolvedValue({ id: 'po-1', documentId: 'doc-1' });

    const result = await useCase.execute('tenant-1', 'scan-1', 'user-1');

    expect(purchaseOrders.create).not.toHaveBeenCalled();
    expect(scans.update).toHaveBeenCalledWith('tenant-1', 'scan-1', {
      status: 'APPLIED',
      appliedDocumentId: 'doc-1',
      error: null,
    });
    expect(idempotency.complete).toHaveBeenCalled();
    expect(result).toMatchObject({ purchaseOrderId: 'po-1', documentId: 'doc-1' });
  });
});
