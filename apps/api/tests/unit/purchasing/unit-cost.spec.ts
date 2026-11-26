import { toBaseUnitCost } from '../../../src/modules/purchasing/domain/unit-cost';

describe('toBaseUnitCost', () => {
  it('converts the invoice cost to the base unit before averaging', () => {
    expect(toBaseUnitCost(12, 3)).toBe(4);
  });

  it('rejects non-positive conversion factors', () => {
    expect(() => toBaseUnitCost(12, 0)).toThrow();
    expect(() => toBaseUnitCost(12, -1)).toThrow();
  });
});
