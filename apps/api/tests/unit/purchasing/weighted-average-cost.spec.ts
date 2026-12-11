import {
  calculateWeightedAverageCost,
  toBaseQuantity,
} from '../../../src/modules/purchasing/domain/unit-cost';

describe('toBaseQuantity', () => {
  it('converts purchase quantities to the product base unit', () => {
    expect(toBaseQuantity(1, 12)).toBe(12);
  });

  it('rejects non-positive conversion factors', () => {
    expect(() => toBaseQuantity(1, 0)).toThrow();
  });
});

describe('calculateWeightedAverageCost', () => {
  it('averages costs in the base unit and rounds to currency decimals', () => {
    expect(
      calculateWeightedAverageCost({
        currentQuantity: 10,
        currentCost: 5,
        receivedQuantityBase: 12,
        unitCostBase: 10,
        decimals: 2,
      }),
    ).toBe(7.73);
  });

  it('keeps the current cost when there is no stock after the receipt', () => {
    expect(
      calculateWeightedAverageCost({
        currentQuantity: 0,
        currentCost: 0,
        receivedQuantityBase: 0,
        unitCostBase: 10,
      }),
    ).toBe(0);
  });
});
