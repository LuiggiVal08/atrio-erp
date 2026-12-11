import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';
import { buildDianInvoiceXml } from '@/modules/fiscal/infrastructure/drivers/dian/dian-ubl-builder';

const base = {
  schemaVersion: 1,
  tenantId: 'tenant-1',
  documentId: 'doc-cn-1',
  documentNumber: 'NC990000001',
  documentType: 'credit_note',
  issuedAt: '2026-11-30T13:50:00.000Z',
  branchId: null,
  issuer: { countryCode: 'CO', taxId: '900123456', legalName: 'Emisor SAS' },
  recipient: {
    taxId: '800987654',
    identificationType: 'NIT_CO',
    legalName: 'Cliente SAS',
    contributorType: null,
  },
  currency: 'COP',
  exchangeRate: null,
  currencyDecimals: 0,
  paymentMeans: { code: '1', meansName: 'Contado' },
  lines: [
    {
      lineNumber: 1,
      description: 'Ajuste',
      quantity: 1,
      unitPrice: 100,
      taxRate: 19,
      discountAmount: 0,
      taxAmount: 19,
      lineTotal: 119,
      taxLiability: 'IVA',
    },
  ],
  taxes: [{ taxType: 'IVA_DEBIT', baseAmount: 100, rate: 19, amount: 19, isWithholding: false }],
  totals: {
    subtotal: 100,
    exemptTotal: 0,
    nonTaxableTotal: 0,
    taxTotal: 19,
    transactionTaxTotal: 0,
    grandTotal: 119,
  },
  previousDocument: {
    documentId: 'inv-1',
    documentNumber: 'SETP990000001',
    documentType: 'sales_invoice',
    fiscalNumber: 'SETP990000001',
    cufe: 'b'.repeat(96),
    issuedAt: '2026-11-29T10:00:00.000Z',
  },
  idempotencyKey: 'op-cn',
} as CanonicalFiscalPayload;

describe('buildDianInvoiceXml notes', () => {
  it('builds CreditNote with CUDE, BillingReference and payment means', () => {
    const xml = buildDianInvoiceXml(base, {
      cude: 'c'.repeat(96),
      profileExecutionId: '2',
      technicalKey: 'K',
      qrBaseUrl: 'https://q/',
    });
    expect(xml).toContain('<CreditNote');
    expect(xml).toContain('<cbc:UUID schemeName="CUDE-SHA384">');
    expect(xml).toContain('<cac:BillingReference>');
    expect(xml).toContain('<cbc:ID>SETP990000001</cbc:ID>');
    expect(xml).toContain('<cbc:UUID schemeName="CUFE-SHA384">');
    expect(xml).toContain('<cac:PaymentMeans>');
    expect(xml).toContain('<cbc:PaymentMeansCode>1</cbc:PaymentMeansCode>');
  });

  it('builds DebitNote and rejects missing BillingReference', () => {
    const dn = {
      ...base,
      documentType: 'debit_note',
      documentNumber: 'ND1',
    } as CanonicalFiscalPayload;
    const xml = buildDianInvoiceXml(dn, {
      cude: 'd'.repeat(96),
      profileExecutionId: '2',
      technicalKey: 'K',
      qrBaseUrl: 'https://q/',
    });
    expect(xml).toContain('<DebitNote');
    expect(() =>
      buildDianInvoiceXml(
        { ...dn, previousDocument: null },
        {
          cude: 'd'.repeat(96),
          profileExecutionId: '2',
          technicalKey: 'K',
          qrBaseUrl: 'https://q/',
        },
      ),
    ).toThrow(/BillingReference/);
  });
});
