import {
  resolveSuggestedSupplierPrice,
  toInvoiceSupplierPriceInput,
} from '../../../src/modules/purchasing/domain/supplier-product-price';

const now = new Date('2026-11-26T00:00:00.000Z');

describe('supplier product prices', () => {
  it('prefers the lowest valid supplier price over the product cost', () => {
    const price = resolveSuggestedSupplierPrice(
      [
        {
          unitCost: 12,
          validFrom: new Date('2026-01-01T00:00:00.000Z'),
          validTo: null,
          isActive: true,
        },
        {
          unitCost: 10,
          validFrom: new Date('2026-01-01T00:00:00.000Z'),
          validTo: null,
          isActive: true,
        },
        {
          unitCost: 8,
          validFrom: new Date('2026-01-01T00:00:00.000Z'),
          validTo: new Date('2026-01-31T00:00:00.000Z'),
          isActive: true,
        },
        {
          unitCost: 7,
          validFrom: new Date('2026-01-01T00:00:00.000Z'),
          validTo: null,
          isActive: false,
        },
      ],
      20,
      now,
    );
    expect(price).toBe(10);
  });

  it('falls back to the product cost when no supplier price is valid', () => {
    expect(resolveSuggestedSupplierPrice([], 20, now)).toBe(20);
  });

  it('builds the invoice price record with INVOICE source', () => {
    expect(
      toInvoiceSupplierPriceInput({
        supplierId: 's1',
        issueDate: '2026-11-26T00:00:00.000Z',
        currency: 'USD',
        productId: 'p1',
        unitPrice: 12,
        userId: 'u1',
      }),
    ).toMatchObject({
      supplierId: 's1',
      productId: 'p1',
      currency: 'USD',
      unitCost: 12,
      source: 'INVOICE',
      lastPurchaseDate: new Date('2026-11-26T00:00:00.000Z'),
    });
  });
});
