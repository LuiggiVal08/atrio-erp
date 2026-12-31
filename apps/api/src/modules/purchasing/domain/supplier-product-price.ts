import { BadRequestException } from '@nestjs/common';

export interface SupplierPriceForSuggestion {
  unitCost: number;
  validFrom: Date;
  validTo?: Date | null;
  isActive: boolean;
}

export interface InvoiceSupplierPriceInput {
  supplierId: string;
  issueDate: string;
  currency: string;
  productId: string;
  unitPrice: number;
  userId: string;
}

export interface SupplierProductPriceRecordInput {
  supplierId: string;
  productId: string;
  currency: string;
  unitCost: number;
  source: 'MANUAL' | 'INVOICE';
  lastPurchaseDate?: Date;
  validFrom: Date;
  minQuantity?: number | null;
  createdBy: string;
}

export function resolveSuggestedSupplierPrice(
  prices: SupplierPriceForSuggestion[],
  productCost: number,
  now: Date = new Date(),
): number {
  const valid = prices
    .filter(
      (price) =>
        price.isActive &&
        price.validFrom.getTime() <= now.getTime() &&
        (!price.validTo || price.validTo.getTime() >= now.getTime()),
    )
    .map((price) => Number(price.unitCost))
    .filter((cost) => Number.isFinite(cost) && cost >= 0);
  return valid.length ? Math.min(...valid) : Number(productCost ?? 0);
}

export function toInvoiceSupplierPriceInput(
  input: InvoiceSupplierPriceInput,
): SupplierProductPriceRecordInput {
  if (!input.supplierId || !input.productId) {
    throw new BadRequestException('Invoice price propagation requires a supplier and a product');
  }
  if (!Number.isFinite(input.unitPrice) || input.unitPrice <= 0) {
    throw new BadRequestException('Invoice price propagation requires a positive unit price');
  }
  const date = new Date(input.issueDate);
  if (Number.isNaN(date.getTime())) throw new BadRequestException('Invoice issue date is invalid');
  return {
    supplierId: input.supplierId,
    productId: input.productId,
    currency: input.currency,
    unitCost: input.unitPrice,
    source: 'INVOICE',
    minQuantity: null,
    lastPurchaseDate: date,
    validFrom: date,
    createdBy: input.userId,
  };
}
