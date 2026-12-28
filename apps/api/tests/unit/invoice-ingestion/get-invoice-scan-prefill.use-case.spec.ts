import { ConflictException, NotFoundException } from '@nestjs/common';

import { GetInvoiceScanPrefillUseCase } from '../../../src/modules/invoice-ingestion/application/get-invoice-scan-prefill.use-case';
import {
  InvoiceScan,
  InvoiceScanData,
} from '../../../src/modules/invoice-ingestion/domain/invoice-scan.entity';

const TENANT_ID = 'tenant-1';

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
  confidence: 0.87,
  error: null,
  dedupeKey: 'invoice-scan:abc',
  appliedDocumentId: null,
  createdById: 'user-1',
  createdAt: new Date('2026-12-25T00:00:00Z'),
  updatedAt: new Date('2026-12-25T00:00:00Z'),
  ...overrides,
});

const makeDraft = () => ({
  supplier: {
    name: 'Distribuidora XYZ',
    taxId: 'J-12345678-9',
    taxIdType: 'RIF',
    taxIdCountry: 'VE',
    matchedPartnerId: 'partner-1',
    matchScore: 1,
  },
  invoice: {
    invoiceNumber: 'FAC-001',
    controlNumber: '00-0001',
    issueDate: '2026-12-01',
    dueDate: '2027-01-15',
    currency: 'USD',
    exchangeRate: 40.5,
    paymentTerms: 'credit_30',
  },
  totals: {
    subtotal: 100,
    taxAmount: 16,
    discountAmount: 5,
    withholdingAmount: null,
    total: 116,
  },
  lines: [
    {
      description: 'Producto A',
      quantity: 2,
      unitPrice: 50,
      taxRate: 16,
      lineTotal: 100,
      matchedProductId: 'product-1',
      matchScore: 1,
    },
    {
      description: 'Producto sin match',
      quantity: 1,
      unitPrice: 10,
      taxRate: null,
      lineTotal: 10,
      matchedProductId: null,
      matchScore: 0,
    },
    {
      description: null,
      quantity: null,
      unitPrice: null,
      taxRate: null,
      lineTotal: null,
      matchedProductId: null,
      matchScore: 0,
    },
  ],
  warnings: ['product_not_matched:Producto sin match'],
  confidence: 0.87,
});

describe('GetInvoiceScanPrefillUseCase', () => {
  let scans: { findById: jest.Mock; update: jest.Mock };
  let useCase: GetInvoiceScanPrefillUseCase;

  beforeEach(() => {
    scans = {
      findById: jest.fn(),
      update: jest.fn(),
    };
    useCase = new GetInvoiceScanPrefillUseCase(scans as unknown as never);
  });

  it('builds a prefill payload from a READY_FOR_REVIEW scan without mutating anything', async () => {
    scans.findById.mockResolvedValue(
      new InvoiceScan(
        makeScanData({ normalizedDraft: makeDraft() as unknown as Record<string, unknown> }),
      ),
    );

    const result = await useCase.execute(TENANT_ID, 'scan-1');

    expect(scans.findById).toHaveBeenCalledWith(TENANT_ID, 'scan-1');
    expect(scans.update).not.toHaveBeenCalled();

    expect(result.scan).toEqual({
      id: 'scan-1',
      status: 'READY_FOR_REVIEW',
      sourceType: 'INVOICE',
      confidence: 0.87,
      appliedDocumentId: null,
    });

    expect(result.supplier).toEqual({
      name: 'Distribuidora XYZ',
      taxId: 'J-12345678-9',
      taxIdType: 'RIF',
      country: 'VE',
      matchedPartnerId: 'partner-1',
      matchScore: 1,
    });

    expect(result.invoice).toEqual({
      invoiceNumber: 'FAC-001',
      issueDate: '2026-12-01',
      dueDate: '2027-01-15',
      currency: 'USD',
      exchangeRate: 40.5,
      paymentTerms: 'credit_30',
    });

    expect(result.purchaseOrder).toEqual({
      vendorId: 'partner-1',
      subtotal: 100,
      taxAmount: 16,
      total: 116,
      currency: 'USD',
      issueDate: '2026-12-01',
      supplierQuoteReference: 'FAC-001',
      supplierTaxIdValue: 'J-12345678-9',
      supplierTaxIdType: 'RIF',
      supplierTaxIdCountry: 'VE',
      supplierNotes: 'AI invoice scan scan-1',
      lines: [
        {
          productId: 'product-1',
          description: 'Producto A',
          quantity: 2,
          unitCost: 50,
          taxRate: 16,
          discountRate: 0,
          conversionFactor: 1,
          priceSource: 'MANUAL',
        },
        {
          productId: undefined,
          description: 'Producto sin match',
          quantity: 1,
          unitCost: 10,
          taxRate: 0,
          discountRate: 0,
          conversionFactor: 1,
          priceSource: 'MANUAL',
        },
      ],
    });
    // No PO line carries a warehouse: warehouse selection stays with the caller.
    for (const line of result.purchaseOrder.lines) {
      expect(line).not.toHaveProperty('warehouseId');
    }

    expect(result.purchaseInvoice).toEqual({
      invoiceNumber: 'FAC-001',
      issueDate: '2026-12-01',
      dueDate: '2027-01-15',
      currency: 'USD',
      exchangeRate: 40.5,
      subtotal: 100,
      taxAmount: 16,
      total: 116,
      discountAmount: 5,
      requiresPurchaseOrder: true,
      lines: [
        {
          description: 'Producto A',
          quantity: 2,
          unitPrice: 50,
          lineTotal: 100,
          taxRate: 16,
          discountRate: 0,
          productId: 'product-1',
          sku: undefined,
        },
        {
          description: 'Producto sin match',
          quantity: 1,
          unitPrice: 10,
          lineTotal: 10,
          taxRate: 0,
          discountRate: 0,
          productId: null,
          sku: undefined,
        },
      ],
    });

    expect(result.warnings).toEqual(['product_not_matched:Producto sin match']);
    expect(result.canApply).toBe(true);
  });

  it('prefills an APPLIED scan (canApply=false) pointing at the applied document', async () => {
    scans.findById.mockResolvedValue(
      new InvoiceScan(
        makeScanData({
          status: 'APPLIED',
          appliedDocumentId: 'DOC-1',
          normalizedDraft: makeDraft() as unknown as Record<string, unknown>,
        }),
      ),
    );

    const result = await useCase.execute(TENANT_ID, 'scan-1');

    expect(result.scan.status).toBe('APPLIED');
    expect(result.scan.appliedDocumentId).toBe('DOC-1');
    expect(result.canApply).toBe(false);
  });

  it('computes PO totals from lines when draft totals are missing', async () => {
    const draft = makeDraft();
    draft.totals = {
      subtotal: null,
      taxAmount: null,
      discountAmount: null,
      withholdingAmount: null,
      total: null,
    } as any;
    // Only the two lines with qty+price count towards the computed totals.
    draft.lines = draft.lines.slice(0, 2);
    scans.findById.mockResolvedValue(
      new InvoiceScan(
        makeScanData({ normalizedDraft: draft as unknown as Record<string, unknown> }),
      ),
    );

    const result = await useCase.execute(TENANT_ID, 'scan-1');

    expect(result.purchaseOrder.subtotal).toBe(110); // 2*50 + 1*10
    expect(result.purchaseOrder.taxAmount).toBe(0);
    expect(result.purchaseOrder.total).toBe(110);
    expect(result.purchaseInvoice.subtotal).toBe(110);
    expect(result.purchaseInvoice.total).toBe(110);
  });

  it('throws NotFound when the scan does not exist', async () => {
    scans.findById.mockResolvedValue(null);

    await expect(useCase.execute(TENANT_ID, 'scan-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(scans.update).not.toHaveBeenCalled();
  });

  it.each(['PENDING', 'PROCESSING', 'FAILED', 'DISCARDED'] as const)(
    'throws Conflict for a scan in status %s',
    async (status) => {
      scans.findById.mockResolvedValue(new InvoiceScan(makeScanData({ status })));

      await expect(useCase.execute(TENANT_ID, 'scan-1')).rejects.toThrow(
        new ConflictException(`Invoice scan scan-1 is not ready for prefill (status=${status})`),
      );
      expect(scans.update).not.toHaveBeenCalled();
    },
  );

  it('throws Conflict when the scan is ready but has no normalized draft', async () => {
    scans.findById.mockResolvedValue(new InvoiceScan(makeScanData({ normalizedDraft: null })));

    await expect(useCase.execute(TENANT_ID, 'scan-1')).rejects.toThrow(
      new ConflictException(
        'Invoice scan scan-1 is not ready for prefill (status=READY_FOR_REVIEW)',
      ),
    );
    expect(scans.update).not.toHaveBeenCalled();
  });

  it('is tenant-scoped: the repository lookup is keyed by (tenantId, id)', async () => {
    scans.findById.mockResolvedValue(null);

    await expect(useCase.execute('other-tenant', 'scan-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(scans.findById).toHaveBeenCalledWith('other-tenant', 'scan-1');
  });
});
