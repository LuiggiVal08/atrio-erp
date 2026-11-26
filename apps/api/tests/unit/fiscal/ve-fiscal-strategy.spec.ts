import { VeFiscalStrategy } from '@atrio/l10n_ve';

describe('Venezuela fiscal strategy', () => {
  it('leaves payment-time IGTF out of document withholdings', () => {
    const strategy = new VeFiscalStrategy();

    const result = strategy.applyWithholdings({
      currency: 'USD',
      subtotal: 100,
      lines: [],
      clientContributorType: 'ordinary',
    } as any);

    expect(result.withholdings.some((withholding) => withholding.taxType === 'IGTF')).toBe(false);
  });
});
