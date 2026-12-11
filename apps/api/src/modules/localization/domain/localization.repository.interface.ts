import { CurrencyRate } from './currency-rate.entity';
import {
  LocalizationTax,
  TaxCalculationBaseValue,
  TaxLiabilityValue,
  TaxTypeValue,
} from './localization-tax.entity';
import { TaxRegime } from './tax-regime.entity';

export interface CreateTaxData {
  tenantId: string;
  name: string;
  rate: number;
  type: TaxTypeValue | string;
  country?: string;
  code?: string | null;
  localCode?: string | null;
  liability?: TaxLiabilityValue;
  calculationBase?: TaxCalculationBaseValue;
  validFrom?: Date;
  validTo?: Date | null;
  taxRegimeId?: string | null;
  exemptReason?: string | null;
}

export interface UpdateTaxData {
  name?: string;
  rate?: number;
  type?: TaxTypeValue | string;
  country?: string;
  code?: string | null;
  localCode?: string | null;
  liability?: TaxLiabilityValue;
  calculationBase?: TaxCalculationBaseValue;
  validFrom?: Date;
  validTo?: Date | null;
  taxRegimeId?: string | null;
  exemptReason?: string | null;
  isActive?: boolean;
}

export interface LocalizationRepository {
  createTax(data: CreateTaxData): Promise<LocalizationTax>;
  createTaxVersion(id: string, data: UpdateTaxData): Promise<LocalizationTax>;
  findAllTaxes(tenantId: string): Promise<LocalizationTax[]>;
  findTaxById(id: string): Promise<LocalizationTax | null>;
  findEffectiveTax(id: string, date: Date): Promise<LocalizationTax | null>;
  findTaxRegimeById(tenantId: string, id: string): Promise<TaxRegime | null>;
  updateTax(id: string, data: UpdateTaxData): Promise<LocalizationTax>;
  deleteTax(id: string): Promise<void>;

  createCurrencyRate(data: {
    tenantId: string;
    fromCurrency: string;
    toCurrency: string;
    rate: number;
    date: Date;
    source?: string;
    provider?: string | null;
  }): Promise<CurrencyRate>;
  upsertCurrencyRate(data: {
    tenantId: string;
    fromCurrency: string;
    toCurrency: string;
    rate: number;
    date: Date;
    source?: string;
    provider?: string | null;
  }): Promise<CurrencyRate>;
  findRates(
    tenantId: string,
    fromCurrency?: string,
    toCurrency?: string,
    date?: Date,
  ): Promise<CurrencyRate[]>;
  findRateAtDate(
    tenantId: string,
    fromCurrency: string,
    toCurrency: string,
    date: Date,
  ): Promise<CurrencyRate | null>;
}
