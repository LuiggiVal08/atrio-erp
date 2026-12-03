export type FiscalDriverKey = 've_imprenta' | 've_maquina' | 'co_dian';

const DRIVER_COUNTRY: Record<FiscalDriverKey, string> = {
  ve_imprenta: 'VE',
  ve_maquina: 'VE',
  co_dian: 'CO',
};

const COUNTRY_DEFAULT: Record<string, FiscalDriverKey> = {
  VE: 've_imprenta',
  CO: 'co_dian',
};

export class UnsupportedFiscalDriverError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedFiscalDriverError';
  }
}

export interface FiscalDriverResolution {
  countryCode: string;
  driverKey: FiscalDriverKey;
}

export class FiscalDriverResolver {
  resolve(input: { countryCode: string; configuredKey?: string | null }): FiscalDriverResolution {
    const countryCode = input.countryCode.toUpperCase();
    const configuredKey = input.configuredKey;

    if (configuredKey) {
      const driverKey = configuredKey as FiscalDriverKey;
      if (!Object.prototype.hasOwnProperty.call(DRIVER_COUNTRY, driverKey)) {
        throw new UnsupportedFiscalDriverError(
          `Fiscal driver "${configuredKey}" is not supported`,
        );
      }
      if (DRIVER_COUNTRY[driverKey] !== countryCode) {
        throw new UnsupportedFiscalDriverError(
          `Fiscal driver "${configuredKey}" is not supported for country ${countryCode}`,
        );
      }
      return { countryCode, driverKey };
    }

    const driverKey = COUNTRY_DEFAULT[countryCode];
    if (!driverKey) {
      throw new UnsupportedFiscalDriverError(`Country ${countryCode} is not supported`);
    }
    return { countryCode, driverKey };
  }
}
