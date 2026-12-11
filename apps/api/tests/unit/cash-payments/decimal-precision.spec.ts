import { Prisma } from '@prisma/client';

/**
 * T1 (RNF-03): monetary precision.
 * Money is stored as DECIMAL in PostgreSQL and represented with Prisma.Decimal at the
 * persistence boundary, so repeated sums never drift. Naive float accumulation does.
 */
describe('Decimal precision (T1)', () => {
  it('sums three 0.10 cash movements to exactly 0.30 using Decimal', () => {
    const amounts = ['0.10', '0.10', '0.10'].map((value) => new Prisma.Decimal(value));
    const total = amounts.reduce((acc, value) => acc.plus(value), new Prisma.Decimal(0));

    expect(total.toFixed(2)).toBe('0.30');
    expect(total.equals(new Prisma.Decimal('0.3'))).toBe(true);
    expect(Number(total)).toBe(0.3);
  });

  it('shows that the equivalent float sum would drift', () => {
    const naive = 0.1 + 0.1 + 0.1;
    expect(naive).not.toBe(0.3);
    expect(naive.toString()).toContain('30000000000000004');
  });

  it('normalizes the float accumulation to two decimals at the reporting boundary', () => {
    const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
    expect(round2(0.1 + 0.1 + 0.1)).toBe(0.3);
  });
});
