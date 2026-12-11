import { NotFoundException } from '@nestjs/common';

import { PrepareFiscalDocumentUseCase } from '@/modules/fiscal/application/prepare-fiscal-document.use-case';
import type { FiscalDocumentSource } from '@/modules/fiscal/domain/canonical-fiscal-document';
import type { FiscalDocumentRepository } from '@/modules/fiscal/domain/fiscal-document.repository.interface';

const source: FiscalDocumentSource = {
  tenantId: '11111111-1111-1111-1111-111111111111',
  documentId: '22222222-2222-2222-2222-222222222222',
  documentNumber: 'INV-2026-001',
  documentType: 'sales_invoice',
  issuedAt: new Date('2026-11-29T10:00:00.000Z'),
  branchId: null,
  tenant: {
    countryCode: 'CO',
    legalName: 'Atrio Test',
    taxId: 'J-123456789',
    fiscalDriverKey: null,
  },
  recipient: {
    taxId: '901234567',
    identificationType: 'NIT',
    legalName: 'Cliente CO',
    contributorType: null,
  },
  currency: 'COP',
  exchangeRate: null,
  currencyDecimals: 0,
  lines: [
    {
      lineNumber: 1,
      description: 'Producto',
      quantity: 1,
      unitPrice: 1000,
      taxRate: 19,
      discountAmount: 0,
      taxAmount: 190,
      lineTotal: 1190,
      taxLiability: 'GRAVADO',
    },
  ],
  taxes: [],
  totals: {
    subtotal: 1000,
    exemptTotal: 0,
    nonTaxableTotal: 0,
    taxTotal: 190,
    transactionTaxTotal: 0,
    grandTotal: 1190,
  },
  originalDocument: null,
  idempotencyKey: 'operation-co-1',
};

describe('PrepareFiscalDocumentUseCase', () => {
  it('returns the existing snapshot without rebuilding it', async () => {
    const existing = { id: 'fiscal-1', status: 'SIGNING' };
    const repo = {
      findByDocumentId: jest.fn().mockResolvedValue(existing),
      loadSource: jest.fn(),
      createFiscalDocument: jest.fn(),
    };
    const useCase = new PrepareFiscalDocumentUseCase(repo as unknown as FiscalDocumentRepository);

    await expect(
      useCase.execute({ documentId: source.documentId, tenantId: source.tenantId }),
    ).resolves.toBe(existing);
    expect(repo.loadSource).not.toHaveBeenCalled();
    expect(repo.createFiscalDocument).not.toHaveBeenCalled();
  });

  it('assembles and persists an immutable DRAFT snapshot with the resolved driver', async () => {
    const created = { id: 'fiscal-2', status: 'DRAFT' };
    const repo = {
      findByDocumentId: jest.fn().mockResolvedValue(null),
      loadSource: jest.fn().mockResolvedValue(source),
      createFiscalDocument: jest.fn().mockResolvedValue(created),
    };
    const useCase = new PrepareFiscalDocumentUseCase(repo as unknown as FiscalDocumentRepository);

    await useCase.execute({ documentId: source.documentId, tenantId: source.tenantId });

    expect(repo.createFiscalDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: source.tenantId,
        documentId: source.documentId,
        countryCode: 'CO',
        driverKey: 'co_dian',
        idempotencyKey: 'operation-co-1',
        operationId: 'operation-co-1',
        schemaVersion: 1,
      }),
    );
    const input = repo.createFiscalDocument.mock.calls[0][0];
    expect(input.canonicalPayload.currencyDecimals).toBe(0);
    expect(input.canonicalHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('fails when the document is not visible to the tenant', async () => {
    const repo = {
      findByDocumentId: jest.fn().mockResolvedValue(null),
      loadSource: jest.fn().mockResolvedValue(null),
      createFiscalDocument: jest.fn(),
    };
    const useCase = new PrepareFiscalDocumentUseCase(repo as unknown as FiscalDocumentRepository);

    await expect(
      useCase.execute({ documentId: source.documentId, tenantId: source.tenantId }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.createFiscalDocument).not.toHaveBeenCalled();
  });
});
