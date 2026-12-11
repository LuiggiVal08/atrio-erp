import { BadRequestException } from '@nestjs/common';

import { assertPriceMargin } from '../../../src/modules/inventory/domain/price-margin';

describe('assertPriceMargin', () => {
  it('rejects prices below cost and below the minimum margin', () => {
    expect(() => assertPriceMargin({ unitPrice: 9, costPrice: 10 })).toThrow(BadRequestException);
    expect(() => assertPriceMargin({ unitPrice: 10, costPrice: 8, minMarginPercent: 30 })).toThrow(
      'minimum margin',
    );
  });

  it('accepts compliant prices and requires reason plus approval for overrides', () => {
    expect(() =>
      assertPriceMargin({ unitPrice: 12, costPrice: 8, minMarginPercent: 25 }),
    ).not.toThrow();
    expect(() =>
      assertPriceMargin({
        unitPrice: 8,
        costPrice: 8,
        overrideReason: 'Promo',
      }),
    ).toThrow('approving user');
    expect(() =>
      assertPriceMargin({
        unitPrice: 8,
        costPrice: 8,
        overrideReason: 'Promo',
        approvedByUserId: 'user-1',
      }),
    ).not.toThrow();
  });

  it('allows an approved override below the minimum margin', () => {
    expect(() =>
      assertPriceMargin({
        unitPrice: 90,
        costPrice: 80,
        minMarginPercent: 20,
        overrideReason: 'Promo',
        approvedByUserId: 'user-1',
      }),
    ).not.toThrow();
  });
});
