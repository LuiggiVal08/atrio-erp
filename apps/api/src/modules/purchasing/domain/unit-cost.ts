import { BadRequestException } from '@nestjs/common';

export function toBaseUnitCost(unitCost: number, conversionFactor: number): number {
  if (!Number.isFinite(conversionFactor) || conversionFactor <= 0) {
    throw new BadRequestException('Product conversion factor must be positive');
  }
  return unitCost / conversionFactor;
}
