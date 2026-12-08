export type TaxLiabilityValue = 'GRAVADO' | 'EXENTO' | 'NO_SUJETO';
export type TaxCalculationBaseValue = 'LINE_NET' | 'SUBTOTAL' | 'CURRENCY_PAYMENT';
export type TaxTypeValue = 'VAT' | 'TRANSACTION_TAX' | 'CONSUMPTION_TAX' | 'RETENTION' | 'OTHER';

export class LocalizationTax {
  public readonly isExempt: boolean;
  public readonly ratePercent: number;
  public readonly rateFactor: number;

  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly name: string,
    public readonly rate: number,
    public readonly type: TaxTypeValue | string,
    public readonly isActive: boolean,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    public readonly country: string = 'VE',
    public readonly liability: TaxLiabilityValue = 'GRAVADO',
    public readonly calculationBase: TaxCalculationBaseValue = 'LINE_NET',
    public readonly validFrom: Date = new Date(),
    public readonly validTo: Date | null = null,
    public readonly code: string | null = null,
    public readonly taxRegimeId: string | null = null,
    public readonly exemptReason: string | null = null,
    public readonly supersededById: string | null = null,
    public readonly localCode: string | null = null,
  ) {
    this.isExempt = liability === 'EXENTO';
    this.ratePercent = Number(rate ?? 0);
    this.rateFactor = this.ratePercent / 100;
  }
}
