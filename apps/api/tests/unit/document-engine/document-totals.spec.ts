import {
  calculateDocumentTotals,
  calculateLineTotals,
} from '../../../src/modules/document-engine/domain/document.entity';

describe('document totals with payment surcharge', () => {
  const lines = [
    {
      subtotal: 100,
      taxAmount: 16,
      discountAmount: 0,
      lineTotal: 116,
    },
  ];

  it('keeps legacy totals when no adjustments are supplied', () => {
    expect(calculateDocumentTotals(lines).grandTotal).toBe(116);
  });

  it('adds the surcharge to grand total without changing taxable base or tax', () => {
    const totals = calculateDocumentTotals(lines, { surchargeTotal: 5.22 });

    expect(totals.subtotal).toBe(100);
    expect(totals.taxTotal).toBe(16);
    expect(totals.discountTotal).toBe(0);
    expect(totals.grandTotal).toBe(121.22);
  });

  it('extracts tax from a price that already includes it', () => {
    const totals = calculateLineTotals({
      quantity: 1,
      unitPrice: 116,
      taxRate: 16,
      discountRate: 0,
      isIncludedInPrice: true,
    });

    expect(totals.subtotal).toBe(100);
    expect(totals.taxAmount).toBe(16);
    expect(totals.lineTotal).toBe(116);
  });

  it('rounds each line using the currency decimal metadata', () => {
    const totals = calculateLineTotals({
      quantity: 3,
      unitPrice: 333.5,
      taxRate: 0,
      currency: 'CLP',
    });

    expect(totals.subtotal).toBe(1001);
    expect(totals.lineTotal).toBe(1001);
  });

  it('separates exempt and non-taxable bases without mixing them with taxable subtotal', () => {
    const exempt = calculateLineTotals({
      quantity: 1,
      unitPrice: 100,
      taxRate: 0,
      liability: 'EXENTO',
    });
    const nonTaxable = calculateLineTotals({
      quantity: 1,
      unitPrice: 50,
      taxRate: 0,
      liability: 'NO_SUJETO',
    });
    const totals = calculateDocumentTotals([
      { ...exempt, lineTotal: 100 },
      { ...nonTaxable, lineTotal: 50 },
    ]);

    expect(exempt.exemptBase).toBe(100);
    expect(exempt.nonTaxableBase).toBe(0);
    expect(nonTaxable.nonTaxableBase).toBe(50);
    expect(totals.subtotal).toBe(0);
    expect(totals.exemptTotal).toBe(100);
    expect(totals.nonTaxableTotal).toBe(50);
    expect(totals.taxTotal).toBe(0);
    expect(totals.grandTotal).toBe(150);
  });
});
