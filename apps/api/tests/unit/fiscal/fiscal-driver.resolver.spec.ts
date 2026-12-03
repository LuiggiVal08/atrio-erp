import {
  FiscalDriverResolver,
  UnsupportedFiscalDriverError,
} from '@/modules/fiscal/domain/fiscal-driver.resolver';

describe('FiscalDriverResolver', () => {
  const resolver = new FiscalDriverResolver();

  it('uses the country default when no modality is configured', () => {
    expect(resolver.resolve({ countryCode: 'VE' })).toEqual({
      countryCode: 'VE',
      driverKey: 've_imprenta',
    });
    expect(resolver.resolve({ countryCode: 'CO', configuredKey: null })).toEqual({
      countryCode: 'CO',
      driverKey: 'co_dian',
    });
  });

  it('honors an explicit modality from the same country', () => {
    expect(resolver.resolve({ countryCode: 'VE', configuredKey: 've_maquina' })).toEqual({
      countryCode: 'VE',
      driverKey: 've_maquina',
    });
  });

  it('rejects a modality from another country', () => {
    expect(() => resolver.resolve({ countryCode: 'VE', configuredKey: 'co_dian' })).toThrow(
      UnsupportedFiscalDriverError,
    );
  });

  it('rejects countries without a driver', () => {
    expect(() => resolver.resolve({ countryCode: 'ES' })).toThrow(UnsupportedFiscalDriverError);
    expect(() => resolver.resolve({ countryCode: 'VE', configuredKey: 'cl_sii' })).toThrow(
      /not supported/,
    );
  });
});
