import { BadRequestException } from '@nestjs/common';

export function assertPriceMargin(input: {
  unitPrice: number;
  costPrice: number;
  minMarginPercent?: number | null;
  overrideReason?: string | null;
  approvedByUserId?: string | null;
}): void {
  const { unitPrice, costPrice } = input;
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    throw new BadRequestException('Unit price must be positive');
  }
  if (unitPrice < costPrice) {
    throw new BadRequestException('Unit price cannot be below cost');
  }
  if (input.minMarginPercent != null) {
    const margin = ((unitPrice - costPrice) / unitPrice) * 100;
    if (margin < input.minMarginPercent) {
      throw new BadRequestException(`Unit price must keep a ${input.minMarginPercent}% minimum margin`);
    }
  }
  if ((input.overrideReason || input.approvedByUserId) && (!input.overrideReason || !input.approvedByUserId)) {
    throw new BadRequestException('Price overrides require a reason and an approving user');
  }
}
