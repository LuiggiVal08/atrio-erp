import { describe, expect, it } from 'vitest';

import { calculatePosTotals, ivaLabel, type CartLine } from '@/modules/pos/store/pos-store';

function line(
  id: string,
  subtotal: number,
  taxRate: number,
  overrides: Partial<CartLine> = {},
): CartLine {
  return {
    id,
    productId: id,
    name: id,
    sku: id,
    barcode: '',
    price: subtotal,
    quantity: 1,
    subtotal,
    inventoryBehavior: 'RESALE',
    blockOnNoStock: false,
    stock: 0,
    taxRate,
    ...overrides,
  };
}

describe('calculatePosTotals', () => {
  it('does not add tax for products without a tax rate', () => {
    const totals = calculatePosTotals([line('a', 10, 0), line('b', 5, 0)]);
    expect(totals).toEqual({
      subtotal: 15,
      taxTotal: 0,
      total: 15,
      baseSubtotal: 15,
      baseTaxTotal: 0,
      baseTotal: 15,
    });
  });

  it('uses each cart line catalog tax rate as a percentage', () => {
    const totals = calculatePosTotals([line('a', 10, 16), line('b', 5, 0)]);
    expect(totals.subtotal).toBe(15);
    expect(totals.taxTotal).toBeCloseTo(1.6, 2);
    expect(totals.total).toBeCloseTo(16.6, 2);
  });

  it('calculates IVA from a 16% catalog rate without multiplying by 16', () => {
    const totals = calculatePosTotals([line('a', 5.2, 16), line('b', 0.65, 16)]);
    expect(totals.subtotal).toBe(5.85);
    expect(totals.taxTotal).toBeCloseTo(0.94, 2);
    expect(totals.total).toBeCloseTo(6.79, 2);
  });

  it('derives the IVA label from catalog rates instead of hardcoding 16%', () => {
    expect(ivaLabel([line('a', 10, 16), line('b', 5, 8)])).toBe('IVA 16% / IVA 8%');
    expect(ivaLabel([line('a', 10, 0)])).toBe('IVA');
  });

  it('derives base totals from cart lines when the POS displays a reference currency', () => {
    const totals = calculatePosTotals([
      line('a', 0.01, 16, { basePrice: 8.5, quantity: 2, subtotal: 0.02 }),
    ]);

    expect(totals).toEqual({
      subtotal: 0.02,
      taxTotal: 0,
      total: 0.02,
      baseSubtotal: 17,
      baseTaxTotal: 2.72,
      baseTotal: 19.72,
    });
  });

  it('keeps base totals equal to reference totals in a single-currency setup', () => {
    const totals = calculatePosTotals([line('a', 10, 16)]);

    expect(totals.baseSubtotal).toBe(10);
    expect(totals.baseTaxTotal).toBe(1.6);
    expect(totals.baseTotal).toBe(11.6);
  });

  it('converts subtotal and tax with the same catalog rate without double rounding', () => {
    const rate = 926.3592;
    const totals = calculatePosTotals([
      line('a', 5.2, 16, { basePrice: 4817.07, catalogRate: rate }),
      line('b', 17, 16, { basePrice: 7874.05, catalogRate: rate, quantity: 2 }),
    ]);

    expect(totals.subtotal).toBe(22.2);
    expect(totals.taxTotal).toBe(3.55);
    expect(totals.baseSubtotal).toBe(20565.17);
    expect(totals.baseTaxTotal).toBe(3290.43);
    expect(totals.baseTotal).toBe(23855.6);
  });

  it('redondea el impuesto base por línea como la API antes de sumar el total', () => {
    const rate = 926.3592;
    const totals = calculatePosTotals([
      line('a', 5.2, 16, { basePrice: 4817.07, catalogRate: rate }),
      line('b', 8.5, 16, { basePrice: 7874.05, catalogRate: rate }),
    ]);

    expect(totals.baseSubtotal).toBe(12691.12);
    expect(totals.baseTaxTotal).toBe(2030.58);
    expect(totals.baseTotal).toBe(14721.7);
  });
});
