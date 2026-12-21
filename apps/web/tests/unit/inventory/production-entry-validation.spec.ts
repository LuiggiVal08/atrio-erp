import { describe, expect, it } from 'vitest';

import { productionEntryFormSchema } from '@/shared/validation/production-entry';

const WAREHOUSE_ID = '22222222-2222-4222-8222-222222222222';
const PRODUCT_ID = '33333333-3333-4333-8333-333333333333';

describe('production entry validation', () => {
  it('accepts a consumption entry with one line', () => {
    const result = productionEntryFormSchema.parse({
      warehouseId: WAREHOUSE_ID,
      kind: 'CONSUMPTION',
      lines: [{ productId: PRODUCT_ID, quantity: '2.5', unitCost: '3.25' }],
    });

    expect(result.lines[0]).toEqual({ productId: PRODUCT_ID, quantity: 2.5, unitCost: 3.25 });
  });

  it('rejects an entry without a product or with a non-positive quantity', () => {
    expect(() =>
      productionEntryFormSchema.parse({
        warehouseId: WAREHOUSE_ID,
        kind: 'OUTPUT',
        lines: [{ productId: '', quantity: 1, unitCost: 0 }],
      }),
    ).toThrow(/Invalid UUID/);

    expect(() =>
      productionEntryFormSchema.parse({
        warehouseId: WAREHOUSE_ID,
        kind: 'OUTPUT',
        lines: [{ productId: PRODUCT_ID, quantity: 0, unitCost: 0 }],
      }),
    ).toThrow(/Too small|expected number to be >0|greater than 0/);
  });
});
