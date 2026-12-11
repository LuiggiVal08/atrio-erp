import { LocalizationTax } from '../../../src/modules/localization/domain/localization-tax.entity';

describe('LocalizationTax', () => {
  const now = new Date();

  it('should create a percentage tax', () => {
    const tax = new LocalizationTax(
      'tax-1',
      'tenant-1',
      'IVA 16%',
      16.0,
      'percentage',
      true,
      now,
      now,
    );
    expect(tax.name).toBe('IVA 16%');
    expect(tax.rate).toBe(16.0);
    expect(tax.type).toBe('percentage');
  });

  it('should create a fixed tax', () => {
    const tax = new LocalizationTax('tax-2', 'tenant-1', 'IGTF 3%', 3.0, 'fixed', true, now, now);
    expect(tax.type).toBe('fixed');
  });

  it('should support inactive taxes', () => {
    const tax = new LocalizationTax(
      'tax-3',
      'tenant-1',
      'Old Tax',
      5.0,
      'percentage',
      false,
      now,
      now,
    );
    expect(tax.isActive).toBe(false);
  });

  it('derives isExempt from liability and exposes the validity window', () => {
    const validFrom = new Date('2026-01-01T00:00:00.000Z');
    const validTo = new Date('2026-12-31T23:59:59.999Z');
    const exempt = new LocalizationTax(
      'tax-4',
      'tenant-1',
      'EXENTO',
      0,
      'percentage',
      true,
      now,
      now,
      'VE',
      'GRAVADO',
      'LINE_NET',
      validFrom,
      validTo,
      undefined,
      'Canarias',
    );
    const notSubject = new LocalizationTax(
      'tax-5',
      'tenant-1',
      'NO SUJETO',
      0,
      'percentage',
      true,
      now,
      now,
      'VE',
      'NO_SUJETO',
      'LINE_NET',
      validFrom,
      undefined,
      undefined,
      undefined,
    );

    expect(exempt.isExempt).toBe(false);
    expect(exempt.validFrom).toEqual(validFrom);
    expect(exempt.validTo).toEqual(validTo);
    expect(exempt.taxRegimeId).toBe('Canarias');
    expect(notSubject.isExempt).toBe(false);
    expect(notSubject.liability).toBe('NO_SUJETO');
  });

  it('marks EXENTO taxes as exempt without changing NO_SUJETO', () => {
    const exempt = new LocalizationTax(
      'tax-6',
      'tenant-1',
      'EXENTO',
      0,
      'percentage',
      true,
      now,
      now,
      'VE',
      'EXENTO',
      'LINE_NET',
      now,
    );

    expect(exempt.isExempt).toBe(true);
  });
});
