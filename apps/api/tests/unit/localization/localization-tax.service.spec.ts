import { BadRequestException, NotFoundException } from '@nestjs/common';

import { LocalizationTaxService } from '../../../src/modules/localization/application/localization-tax.service';
import { LocalizationTax } from '../../../src/modules/localization/domain/localization-tax.entity';
import { LocalizationRepository } from '../../../src/modules/localization/domain/localization.repository.interface';
import { PrismaLocalizationRepository } from '../../../src/modules/localization/infrastructure/prisma-localization.repository';

describe('LocalizationTaxService', () => {
  let service: LocalizationTaxService;
  const mockRepo: LocalizationRepository = {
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
  };

  beforeEach(() => {
    service = new LocalizationTaxService(mockRepo);
    jest.clearAllMocks();
  });

  it('should create a tax', async () => {
    (mockRepo.createTax as jest.Mock).mockResolvedValue({
      id: 'tax-1',
      name: 'IVA',
      rate: 16,
      type: 'percentage',
    });
    const result = await service.create({
      tenantId: 't1',
      name: 'IVA',
      rate: 16,
      type: 'percentage',
    });
    expect(result).toHaveProperty('id', 'tax-1');
  });

  it('should create a tax scoped to a country', async () => {
    (mockRepo.createTax as jest.Mock).mockResolvedValue({ id: 'tax-2' });

    await service.create({
      tenantId: 't1',
      name: 'IGTF',
      rate: 3,
      type: 'percentage',
      country: 'CO',
    });

    expect(mockRepo.createTax).toHaveBeenCalledWith(expect.objectContaining({ country: 'CO' }));
  });

  it('should find all taxes', async () => {
    (mockRepo.findAllTaxes as jest.Mock).mockResolvedValue([{ id: 'tax-1' }]);
    const result = await service.findAll('t1');
    expect(result).toHaveLength(1);
  });

  it('should find tax by id', async () => {
    (mockRepo.findTaxById as jest.Mock).mockResolvedValue({ id: 'tax-1' });
    const result = await service.findById('tax-1');
    expect(result).toHaveProperty('id', 'tax-1');
  });

  it('should throw when tax not found', async () => {
    (mockRepo.findTaxById as jest.Mock).mockResolvedValue(null);
    await expect(service.findById('missing')).rejects.toThrow('Tax not found');
  });

  it('rejects access when tax belongs to another tenant', async () => {
    (mockRepo.findTaxById as jest.Mock).mockResolvedValue(
      new LocalizationTax('tax-1', 't-other', 'IVA', 16, 'VAT', true, new Date(), new Date()),
    );

    await expect(service.findById('tax-1', 't1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.update('tax-1', { name: 'IVA Nuevo' }, 't1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('normalizes trimmed strings and clears empty codes on update', async () => {
    const existing = new LocalizationTax(
      'tax-1',
      't1',
      'IVA',
      16,
      'VAT',
      true,
      new Date('2026-01-01'),
      new Date('2026-01-01'),
      'VE',
      'GRAVADO',
      'LINE_NET',
      new Date('2026-01-01'),
      null,
      'VE_IVA_16',
      null,
      null,
      null,
      'G',
    );
    (mockRepo.findTaxById as jest.Mock).mockResolvedValue(existing);
    (mockRepo.createTaxVersion as jest.Mock).mockResolvedValue(existing);

    await service.update(
      'tax-1',
      {
        name: '  IVA General  ',
        rate: 16,
        type: 'VAT',
        country: ' ve ',
        code: '   ',
        localCode: '',
      },
      't1',
    );

    expect(mockRepo.createTaxVersion).toHaveBeenCalledWith(
      'tax-1',
      expect.objectContaining({
        name: 'IVA General',
        country: 'VE',
        code: null,
        localCode: null,
      }),
    );
  });

  it('updates in place when only non-versioned fields like isActive or type change', async () => {
    const existing = new LocalizationTax(
      'tax-1',
      't1',
      'IVA',
      16,
      'VAT',
      true,
      new Date('2026-01-01'),
      new Date('2026-01-01'),
      'VE',
      'GRAVADO',
      'LINE_NET',
      new Date('2026-01-01'),
      null,
      'VE_IVA_16',
      null,
      null,
      null,
      'G',
    );
    (mockRepo.findTaxById as jest.Mock).mockResolvedValue(existing);
    (mockRepo.updateTax as jest.Mock).mockResolvedValue({ ...existing, isActive: false });

    await service.update(
      'tax-1',
      {
        name: 'IVA',
        rate: 16,
        type: 'VAT',
        country: 'VE',
        code: 'VE_IVA_16',
        localCode: 'G',
        isActive: false,
      },
      't1',
    );

    expect(mockRepo.createTaxVersion).not.toHaveBeenCalled();
    expect(mockRepo.updateTax).toHaveBeenCalledWith(
      'tax-1',
      expect.objectContaining({ isActive: false }),
    );
  });

  it('rejects editing a superseded tax version', async () => {
    const superseded = new LocalizationTax(
      'tax-old',
      't1',
      'IVA',
      16,
      'VAT',
      true,
      new Date('2026-01-01'),
      new Date('2026-01-01'),
      'VE',
      'GRAVADO',
      'LINE_NET',
      new Date('2026-01-01'),
      new Date('2026-06-01'),
    );
    (mockRepo.findTaxById as jest.Mock).mockResolvedValue(superseded);

    await expect(service.update('tax-old', { name: 'IVA 2' }, 't1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('PrismaLocalizationRepository.createTaxVersion', () => {
  it('sets supersededById to null on replacement, preserves isActive, and re-links active references', async () => {
    const current = {
      id: 'tax-1',
      tenantId: 't1',
      name: 'IVA',
      rate: 16,
      type: 'VAT',
      country: 'VE',
      code: 'VE_IVA_16',
      localCode: 'G',
      liability: 'GRAVADO',
      calculationBase: 'LINE_NET',
      validFrom: new Date('2026-01-01'),
      validTo: null,
      taxRegimeId: null,
      exemptReason: null,
      isActive: false,
      supersededById: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    };
    const replacement = { ...current, id: 'tax-2', rate: 18 };
    const tx = {
      localizationTax: {
        create: jest.fn().mockResolvedValue(replacement),
        update: jest.fn().mockResolvedValue({}),
      },
      product: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      productCategory: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      taxRegime: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      paymentMethod: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    const prisma = {
      localizationTax: { findUnique: jest.fn().mockResolvedValue(current) },
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };

    const repo = new PrismaLocalizationRepository(prisma as any);
    const result = await repo.createTaxVersion('tax-1', { rate: 18 });

    expect(tx.localizationTax.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        rate: 18,
        isActive: false,
        supersededById: null,
      }),
    });
    expect(tx.localizationTax.update).toHaveBeenCalledWith({
      where: { id: 'tax-1' },
      data: expect.objectContaining({ supersededById: 'tax-2' }),
    });
    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', taxId: 'tax-1' },
      data: { taxId: 'tax-2' },
    });
    expect(tx.paymentMethod.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', transactionTaxId: 'tax-1' },
      data: { transactionTaxId: 'tax-2' },
    });
    expect(result.id).toBe('tax-2');
  });
});
