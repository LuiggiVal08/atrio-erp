export class TaxRegime {
  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly code: string,
    public readonly countryCode: string,
    public readonly name: string,
    public readonly defaultTaxId: string | null,
    public readonly isActive: boolean,
    public readonly createdAt: Date,
  ) {}
}
