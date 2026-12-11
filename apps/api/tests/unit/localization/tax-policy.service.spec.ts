import { BadRequestException } from '@nestjs/common';

import { LocalizationTaxService } from '../../../src/modules/localization/application/localization-tax.service';
import { TaxPolicyService } from '../../../src/modules/localization/application/tax-policy.service';
import { LocalizationTax } from '../../../src/modules/localization/domain/localization-tax.entity';
import { LocalizationRepository } from '../../../src/modules/localization/domain/localization.repository.interface';

describe('TaxPolicyService', () => {
  const now = new Date('2026-06-15T12:00:00.000Z');
  const tax = (
    id: string,
    rate: number,
    liability: 'GRAVADO' | 'EXENTO' | 'NO_SUJETO' = 'GRAVADO',
  ) =>
    new LocalizationTax(
      id,
      'tenant-1',
      id,
      rate,
      'percentage',
      true,
      now,
      now,
      'VE',
      liability,
      'LINE_NET',
      new Date('2026-01-01T00:00:00.000Z'),
      undefined,
      undefined,
    );

  const mockRepo = {
    createTax: jest.fn(),
    findAllTaxes: jest.fn(),
    findTaxById: jest.fn(),
    updateTax: jest.fn(),
    createTaxVersion: jest.fn(),
    findEffectiveTax: jest.fn(),
    findTaxRegimeById: jest.fn(),
    deleteTax: jest.fn(),
    createCurrencyRate: jest.fn(),
    upsertCurrencyRate: jest.fn(),
    findRates: jest.fn(),
    findRateAtDate: jest.fn(),
  } as unknown as LocalizationRepository;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('prefers the product tax over category and regime defaults', async () => {
    (mockRepo.findEffectiveTax as jest.Mock).mockResolvedValue(tax('product-tax', 16));
    const service = new TaxPolicyService(mockRepo);

    await expect(
      service.resolve({
        tenantId: 'tenant-1',
        productTaxId: 'product-tax',
        categoryTaxId: 'category-tax',
        taxRegimeId: 'regime-1',
        date: now,
      }),
    ).resolves.toMatchObject({ id: 'product-tax', rate: 16, taxRate: 16, bucket: 'taxable' });
    expect(mockRepo.findEffectiveTax).toHaveBeenCalledWith('product-tax', now);
    expect(mockRepo.findEffectiveTax).toHaveBeenCalledTimes(1);
  });

  it('falls back to category then regime default tax', async () => {
    const service = new TaxPolicyService(mockRepo);
    (mockRepo.findEffectiveTax as jest.Mock).mockImplementation(async (id: string) =>
      id === 'category-tax' ? tax('category-tax', 10) : null,
    );

    await expect(
      service.resolve({
        tenantId: 'tenant-1',
        categoryTaxId: 'category-tax',
        taxRegimeId: 'regime-1',
        date: now,
      }),
    ).resolves.toMatchObject({ id: 'category-tax', rate: 10, bucket: 'taxable' });

    (mockRepo.findTaxRegimeById as jest.Mock).mockResolvedValue({
      id: 'regime-1',
      defaultTaxId: 'regime-tax',
    });
    (mockRepo.findEffectiveTax as jest.Mock).mockImplementation(async (id: string) =>
      id === 'regime-tax' ? tax('regime-tax', 8) : null,
    );

    await expect(
      service.resolve({
        tenantId: 'tenant-1',
        taxRegimeId: 'regime-1',
        date: now,
      }),
    ).resolves.toMatchObject({ id: 'regime-tax', rate: 8, bucket: 'taxable' });
  });

  it('maps EXENTO and NO_SUJETO to zero-rate buckets without mixing them', async () => {
    const service = new TaxPolicyService(mockRepo);
    (mockRepo.findEffectiveTax as jest.Mock)
      .mockResolvedValueOnce(tax('exempt-tax', 16, 'EXENTO'))
      .mockResolvedValueOnce(tax('non-taxable-tax', 16, 'NO_SUJETO'));

    await expect(
      service.resolve({ tenantId: 'tenant-1', productTaxId: 'exempt-tax', date: now }),
    ).resolves.toMatchObject({ taxRate: 0, isExempt: true, bucket: 'exempt' });
    await expect(
      service.resolve({ tenantId: 'tenant-1', productTaxId: 'non-taxable-tax', date: now }),
    ).resolves.toMatchObject({ taxRate: 0, isExempt: false, bucket: 'nonTaxable' });
  });

  it('returns null when no effective tax applies', async () => {
    (mockRepo.findEffectiveTax as jest.Mock).mockResolvedValue(null);
    const service = new TaxPolicyService(mockRepo);

    await expect(service.resolve({ tenantId: 'tenant-1', date: now })).resolves.toBeNull();
  });
});

describe('LocalizationTaxService versioning', () => {
  const now = new Date('2026-06-15T12:00:00.000Z');
  const existing = new LocalizationTax(
    'tax-1',
    'tenant-1',
    'IVA',
    16,
    'percentage',
    true,
    now,
    now,
    'VE',
    'GRAVADO',
    'LINE_NET',
    new Date('2026-01-01T00:00:00.000Z'),
  );

  const mockRepo = {
    createTax: jest.fn(),
    findAllTaxes: jest.fn(),
    findTaxById: jest.fn(),
    updateTax: jest.fn(),
    createTaxVersion: jest.fn(),
    findEffectiveTax: jest.fn(),
    findTaxRegimeById: jest.fn(),
    deleteTax: jest.fn(),
    createCurrencyRate: jest.fn(),
    upsertCurrencyRate: jest.fn(),
    findRates: jest.fn(),
    findRateAtDate: jest.fn(),
  } as unknown as LocalizationRepository;

  beforeEach(() => {
    jest.clearAllMocks();
    (mockRepo.findTaxById as jest.Mock).mockResolvedValue(existing);
  });

  it('creates a new tax version when the rate changes instead of overwriting the rate', async () => {
    const replacement = new LocalizationTax(
      'tax-2',
      'tenant-1',
      'IVA',
      18,
      'percentage',
      true,
      now,
      now,
      'VE',
      'GRAVADO',
      'LINE_NET',
      now,
    );
    (mockRepo.createTaxVersion as jest.Mock).mockResolvedValue(replacement);
    const service = new LocalizationTaxService(mockRepo);

    const result = await service.update('tax-1', { rate: 18, validFrom: now.toISOString() });

    expect(mockRepo.updateTax).not.toHaveBeenCalled();
    expect(mockRepo.createTaxVersion).toHaveBeenCalledWith(
      'tax-1',
      expect.objectContaining({ rate: 18, validFrom: now }),
    );
    expect(result.rate).toBe(18);
  });

  it('rejects a validity window where validTo is before validFrom', async () => {
    const service = new LocalizationTaxService(mockRepo);

    await expect(
      service.update('tax-1', {
        validFrom: '2026-06-15T00:00:00.000Z',
        validTo: '2026-06-14T00:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
