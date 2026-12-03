import {
  CANONICAL_SCHEMA_VERSION,
  assembleCanonicalFiscalDocument,
  type FiscalDocumentSource,
} from '@/modules/fiscal/domain/canonical-fiscal-document';

const source: FiscalDocumentSource = {
  tenantId: '11111111-1111-1111-1111-111111111111',
  documentId: '22222222-2222-2222-2222-222222222222',
  documentNumber: 'INV-2026-001',
  documentType: 'sales_invoice',
  issuedAt: new Date('2026-11-29T10:00:00.000Z'),
  branchId: null,
  tenant: {
    countryCode: 'VE',
    legalName: 'Atrio Test',
    taxId: 'J-123456789',
    fiscalDriverKey: null,
  },
  recipient: {
    taxId: 'V-987654321',
    identificationType: 'RIF',
    legalName: 'Cliente Prueba',
    contributorType: 'special',
  },
  currency: 'VES',
  exchangeRate: '40.000000',
  currencyDecimals: 2,
  lines: [
    {
      lineNumber: 1,
      description: 'Servicio',
      quantity: '2.0000',
      unitPrice: '10.1000',
      taxRate: '16.00',
      discountAmount: '0.00',
      taxAmount: '3.2300',
      lineTotal: '23.4300',
      taxLiability: 'GRAVADO',
    },
  ],
  taxes: [
    {
      taxType: 'IVA_DEBIT',
      baseAmount: '20.2000',
      rate: '16.00',
      amount: '3.2300',
      isWithholding: false,
    },
  ],
  totals: {
    subtotal: '20.2000',
    exemptTotal: '0.00',
    nonTaxableTotal: '0.00',
    taxTotal: '3.2300',
    transactionTaxTotal: '0.00',
    grandTotal: '23.4300',
  },
  originalDocument: null,
  idempotencyKey: 'sale-operation-1',
};

describe('assembleCanonicalFiscalDocument', () => {
  it('builds a versioned snapshot with normalized numbers and a sha256 hash', () => {
    const { payload, hash } = assembleCanonicalFiscalDocument(source);

    expect(payload.schemaVersion).toBe(CANONICAL_SCHEMA_VERSION);
    expect(payload.issuer).toEqual({
      countryCode: 'VE',
      taxId: 'J-123456789',
      legalName: 'Atrio Test',
    });
    expect(payload.recipient.contributorType).toBe('special');
    expect(payload.lines[0]).toMatchObject({
      quantity: 2,
      unitPrice: 10.1,
      taxRate: 16,
      lineTotal: 23.43,
    });
    expect(payload.totals.grandTotal).toBe(23.43);
    expect(payload.previousDocument).toBeNull();
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('produces the same hash for equivalent numeric representations', () => {
    const first = assembleCanonicalFiscalDocument(source);
    const second = assembleCanonicalFiscalDocument({
      ...source,
      exchangeRate: 40,
      lines: [{ ...source.lines[0], quantity: 2, unitPrice: 10.1, taxRate: 16 }],
      taxes: [{ ...source.taxes[0], rate: 16 }],
      totals: { ...source.totals, grandTotal: 23.43 },
    });

    expect(second.hash).toBe(first.hash);
  });

  it('includes the referenced previous document for credit notes', () => {
    const { payload } = assembleCanonicalFiscalDocument({
      ...source,
      documentType: 'credit_note',
      originalDocument: {
        documentId: '33333333-3333-3333-3333-333333333333',
        documentNumber: 'INV-2026-000',
        documentType: 'sales_invoice',
        fiscalNumber: 'FAC-0001',
      },
    });

    expect(payload.previousDocument).toMatchObject({
      documentNumber: 'INV-2026-000',
      fiscalNumber: 'FAC-0001',
    });
  });

  it('changes the hash when the idempotency key changes', () => {
    const first = assembleCanonicalFiscalDocument(source);
    const second = assembleCanonicalFiscalDocument({ ...source, idempotencyKey: 'other-key' });

    expect(second.hash).not.toBe(first.hash);
  });
});
