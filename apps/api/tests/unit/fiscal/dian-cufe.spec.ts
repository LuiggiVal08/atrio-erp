import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';
import { calculateDianCufe } from '@/modules/fiscal/infrastructure/drivers/dian/dian-cufe';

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
      description: 'Servicio',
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
  idempotencyKey: 'op-1',
} as CanonicalFiscalPayload;

describe('calculateDianCufe', () => {
  it('returns deterministic sha384 hex for same inputs', () => {
    const input = {
      invoiceNumber: payload.documentNumber,
      issueDate: '2026-11-30',
      issueTime: '13:50:00-05:00',
      lineExtensionAmount: '100.00',
      taxCode1: '01',
      taxAmount1: '19.00',
      taxCode2: '04',
      taxAmount2: '0.00',
      taxCode3: '03',
      taxAmount3: '0.00',
      payableAmount: '119.00',
      supplierNit: '900123456',
      customerNit: '800987654',
      technicalKey: 'TEST_TECHNICAL_KEY',
      environment: '2' as const,
    };
    const a = calculateDianCufe(input);
    const b = calculateDianCufe(input);
    expect(a).toBe(b);
    expect(a).toMatch(/^[a-f0-9]{96}$/);
  });

  it('changes hash when technical key changes', () => {
    const base = {
      invoiceNumber: 'SETP990000001',
      issueDate: '2026-11-30',
      issueTime: '13:50:00-05:00',
      lineExtensionAmount: '100.00',
      taxCode1: '01',
      taxAmount1: '19.00',
      taxCode2: '04',
      taxAmount2: '0.00',
      taxCode3: '03',
      taxAmount3: '0.00',
      payableAmount: '119.00',
      supplierNit: '900123456',
      customerNit: '800987654',
      environment: '2' as const,
    };
    expect(calculateDianCufe({ ...base, technicalKey: 'A' })).not.toBe(
      calculateDianCufe({ ...base, technicalKey: 'B' }),
    );
  });
});
