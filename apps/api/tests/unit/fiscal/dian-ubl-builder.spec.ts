import { buildDianInvoiceXml } from '@/modules/fiscal/infrastructure/drivers/dian/dian-ubl-builder';
import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';

const payload = {
  schemaVersion: 1,
  tenantId: 'tenant-1',
  documentId: 'doc-1',
  documentNumber: 'SETP990000001',
  documentType: 'sales_invoice',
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
  lines: [
    {
      lineNumber: 1,
      description: 'Servicio técnico',
      quantity: 1,
      unitPrice: 100,
      taxRate: 19,
      discountAmount: 0,
      taxAmount: 19,
      lineTotal: 119,
      taxLiability: 'GRAVADO',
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
  previousDocument: null,
  paymentMeans: { code: '1', meansName: 'Contado' },
  idempotencyKey: 'op-1',
} as CanonicalFiscalPayload;

describe('buildDianInvoiceXml', () => {
  it('builds a UBL 2.1 Invoice with CUFE, supplier, customer and totals', () => {
    const xml = buildDianInvoiceXml(payload, {
      cufe: 'a'.repeat(96),
      profileExecutionId: '2',
      softwareId: 'SOFTWARE_ID',
      softwarePin: '12345',
      technicalKey: 'TEST_TECHNICAL_KEY',
      qrBaseUrl: 'https://catalogo-vpfe-hab.dian.gov.co/document/searchqr?documentkey=',
    });

    expect(xml).toContain('<Invoice');
    expect(xml).toContain('urn:oasis:names:specification:ubl:schema:xsd:Invoice-2');
    expect(xml).toContain('<cbc:ProfileExecutionID>2</cbc:ProfileExecutionID>');
    expect(xml).toContain(`<cbc:UUID schemeName="CUFE-SHA384">${'a'.repeat(96)}</cbc:UUID>`);
    expect(xml).toContain('<cbc:ID>SETP990000001</cbc:ID>');
    expect(xml).toContain('<cac:AccountingSupplierParty>');
    expect(xml).toContain('<cac:AccountingCustomerParty>');
    expect(xml).toContain('<cac:PaymentMeans>');
    expect(xml).toContain('<cbc:PaymentMeansCode>1</cbc:PaymentMeansCode>');
    expect(xml).toContain(
      '<cbc:LineExtensionAmount currencyID="COP">100.00</cbc:LineExtensionAmount>',
    );
    expect(xml).toContain('<cbc:PayableAmount currencyID="COP">119.00</cbc:PayableAmount>');
    expect(xml).toContain('<cbc:Description>Servicio técnico</cbc:Description>');
  });
});
