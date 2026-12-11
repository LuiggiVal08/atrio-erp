export interface CountryTaxPreset {
  code: string;
  name: string;
  rate: number;
  type: 'VAT' | 'TRANSACTION_TAX';
  liability: 'GRAVADO' | 'EXENTO';
  calculationBase: 'LINE_NET' | 'CURRENCY_PAYMENT';
}

export interface CountryLocalizationFeatures {
  supportsAutomaticWithholdings: boolean;
  supportsMultiCurrencyPos: boolean;
  requiresIGTF: boolean;
  requiresSpecialTaxpayerForWithholdings: boolean;
}

export interface CountryLocalizationPreset {
  country: string;
  baseCurrency: string;
  features: CountryLocalizationFeatures;
  taxes: readonly CountryTaxPreset[];
}

export const COUNTRY_LOCALIZATION_PRESETS: Readonly<Record<string, CountryLocalizationPreset>> = {
  VE: {
    country: 'VE',
    baseCurrency: 'VES',
    features: {
      supportsAutomaticWithholdings: false,
      supportsMultiCurrencyPos: true,
      requiresIGTF: true,
      requiresSpecialTaxpayerForWithholdings: true,
    },
    taxes: [
      {
        code: 'VE_IVA_16',
        name: 'IVA General 16%',
        rate: 16,
        type: 'VAT',
        liability: 'GRAVADO',
        calculationBase: 'LINE_NET',
      },
      {
        code: 'VE_EXENTO_0',
        name: 'Exento 0%',
        rate: 0,
        type: 'VAT',
        liability: 'EXENTO',
        calculationBase: 'LINE_NET',
      },
      {
        code: 'VE_IGTF_3',
        name: 'IGTF 3%',
        rate: 3,
        type: 'TRANSACTION_TAX',
        liability: 'GRAVADO',
        calculationBase: 'CURRENCY_PAYMENT',
      },
    ],
  },
  CO: {
    country: 'CO',
    baseCurrency: 'COP',
    features: {
      supportsAutomaticWithholdings: true,
      supportsMultiCurrencyPos: false,
      requiresIGTF: false,
      requiresSpecialTaxpayerForWithholdings: false,
    },
    taxes: [
      {
        code: 'CO_IVA_19',
        name: 'IVA General 19%',
        rate: 19,
        type: 'VAT',
        liability: 'GRAVADO',
        calculationBase: 'LINE_NET',
      },
      {
        code: 'CO_IVA_5',
        name: 'IVA Reducido 5%',
        rate: 5,
        type: 'VAT',
        liability: 'GRAVADO',
        calculationBase: 'LINE_NET',
      },
      {
        code: 'CO_EXENTO_0',
        name: 'Exento / Excluido 0%',
        rate: 0,
        type: 'VAT',
        liability: 'EXENTO',
        calculationBase: 'LINE_NET',
      },
    ],
  },
};

export function getCountryLocalizationPreset(
  country: string,
): CountryLocalizationPreset | undefined {
  return COUNTRY_LOCALIZATION_PRESETS[country.trim().toUpperCase()];
}

export function getCountryLocalizationFeatures(
  country?: string | null,
): CountryLocalizationFeatures | undefined {
  return country ? getCountryLocalizationPreset(country)?.features : undefined;
}
