import { calculateDocumentTotals, calculateLineTotals } from '../../../src/modules/document-engine/domain/document.entity';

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
});
