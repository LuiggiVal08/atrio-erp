import { BadRequestException } from '@nestjs/common';

export interface WeightedAverageCostInput {
  currentQuantity: number;
  currentCost: number;
  receivedQuantityBase: number;
  unitCostBase: number;
  decimals?: number;
}

export function toBaseUnitCost(unitCost: number, conversionFactor: number): number {
  assertConversionFactor(conversionFactor);
  return unitCost / conversionFactor;
}

export function toBaseQuantity(quantity: number, conversionFactor: number): number {
  assertConversionFactor(conversionFactor);
  return quantity * conversionFactor;
}

export function calculateWeightedAverageCost(input: WeightedAverageCostInput): number {
  const { currentQuantity, currentCost, receivedQuantityBase, unitCostBase, decimals = 2 } = input;
  if (currentQuantity < 0 || receivedQuantityBase < 0) {
    throw new BadRequestException('Cost quantities cannot be negative');
  }
  const after = currentQuantity + receivedQuantityBase;
  if (after === 0) return currentCost;
  const raw = (currentCost * currentQuantity + unitCostBase * receivedQuantityBase) / after;
  const factor = 10 ** decimals;
  return Math.round(raw * factor) / factor;
}

function assertConversionFactor(conversionFactor: number): void {
  if (!Number.isFinite(conversionFactor) || conversionFactor <= 0) {
    throw new BadRequestException('Product conversion factor must be positive');
  }
}
