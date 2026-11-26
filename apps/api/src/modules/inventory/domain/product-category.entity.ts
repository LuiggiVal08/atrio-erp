export class ProductCategory {
  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly name: string,
    public readonly parentId: string | null,
    public readonly imageFileId: string | null,
    public readonly createdAt: Date,
    public readonly defaultTaxId: string | null = null,
    public readonly minMarginPercent: number | null = null,
  ) {}
}
