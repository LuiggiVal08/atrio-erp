import { calculateLineSurcharge } from '../../../src/modules/pos/application/quick-sale.service';

describe('quick sale line surcharge', () => {
  it('calculates a 3% surcharge and the received amount', () => {
    const result = calculateLineSurcharge(174, 0.03);

    expect(result.rate).toBe(0.03);
    expect(result.surchargeAmount).toBe(5.22);
    expect(result.receivedAmount).toBe(179.22);
    expect(result.factor).toBeCloseTo(179.22 / 174, 6);
  });

  it('ignores null and negative commission rates', () => {
    expect(calculateLineSurcharge(100, null).surchargeAmount).toBe(0);
    expect(calculateLineSurcharge(100, -0.05).surchargeAmount).toBe(0);
  });

  it('rounds per line before summing', () => {
    const first = calculateLineSurcharge(33.33, 0.03);
    const second = calculateLineSurcharge(66.67, 0.03);

    expect(first.surchargeAmount).toBe(1);
    expect(second.surchargeAmount).toBe(2);
    expect(first.surchargeAmount + second.surchargeAmount).toBe(3);
  });
});
