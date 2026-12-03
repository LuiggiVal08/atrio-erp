export class PriceListItem {
  constructor(
    public readonly id: string,
    public readonly revisionId: string,
    public readonly priceListId: string,
    public readonly productId: string,
    public readonly unitPrice: number,
    public readonly purchaseUnit: string,
    public readonly conversionFactor: number,
    public readonly baseUnitCost: number,
    public readonly minQuantity: number | null,
    public readonly createdAt: Date,
  ) {}
}

export class PriceListRevision {
  constructor(
    public readonly id: string,
    public readonly revisionId: string,
    public readonly tenantId: string,
    public readonly priceListId: string,
    public readonly revisionNumber: number,
    public readonly currency: string,
    public readonly validFrom: Date | null,
    public readonly validTo: Date | null,
    public readonly isActive: boolean,
    public readonly supersedesId: string | null,
    public readonly createdAt: Date,
    public readonly items?: PriceListItem[],
    public readonly itemCount?: number,
  ) {}
}

export class PriceList {
  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly name: string,
    public readonly type: string,
    public readonly currency: string,
    public readonly vendorId: string | null,
    public readonly validFrom: Date | null,
    public readonly validTo: Date | null,
    public readonly isActive: boolean,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    public readonly items?: PriceListItem[],
    public readonly vendorName?: string,
    public readonly revisionId?: string,
    public readonly revisionNumber?: number,
    public readonly itemCount?: number,
  ) {}
}
