import { BadRequestException } from '@nestjs/common';

import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { ExchangeRateSyncService } from '../../../src/modules/localization/application/exchange-rate-sync.service';
import { FrankfurterProvider } from '../../../src/modules/localization/application/frankfurter-provider';
import { OpenErApiProvider } from '../../../src/modules/localization/application/open-er-api-provider';
import { LocalizationRepository } from '../../../src/modules/localization/domain/localization.repository.interface';

describe('ExchangeRateSyncService', () => {
  const repo: Partial<LocalizationRepository> = {
    upsertCurrencyRate: jest.fn(),
  };
  const prisma = {
    tenant: {
      findUnique: jest.fn().mockResolvedValue({ settings: { exchangeRateProviders: 'automatic' } }),
    },
  } as unknown as PrismaService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses the next provider when the first provider fails', async () => {
    const openErApi = new OpenErApiProvider();
    jest.spyOn(openErApi, 'fetchQuote').mockRejectedValue(new Error('timeout'));
    const frankfurter = new FrankfurterProvider();
    jest.spyOn(frankfurter, 'fetchQuote').mockResolvedValue({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      rate: 36.5,
      effectiveDate: new Date('2026-10-31T00:00:00Z'),
    });
    (repo.upsertCurrencyRate as jest.Mock).mockResolvedValue({ id: 'rate-1' });
    const service = new ExchangeRateSyncService(
      repo as LocalizationRepository,
      openErApi,
      frankfurter,
      prisma,
    );

    const result = await service.sync(
      'tenant-1',
      'USD',
      'VES',
      ['open-er-api', 'frankfurter'],
      new Date('2026-10-31T12:00:00Z'),
    );

    expect(result.provider).toBe('frankfurter');
    expect(result.providerName).toBe('Frankfurter');
    expect(result.rate).toBe(36.5);
    expect(result.ageDays).toBe(0);
    expect(result.maxAgeDays).toBe(7);
    expect(repo.upsertCurrencyRate).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 36.5,
        source: 'sync',
        provider: 'frankfurter',
      }),
    );
  });

  it('previews a fresh quote without persisting it', async () => {
    const frankfurter = new FrankfurterProvider();
    jest.spyOn(frankfurter, 'fetchQuote').mockResolvedValue({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      rate: 36.5,
      effectiveDate: new Date('2026-11-23T00:00:00Z'),
    });
    const service = new ExchangeRateSyncService(
      repo as LocalizationRepository,
      new OpenErApiProvider(),
      frankfurter,
      prisma,
    );

    const result = await service.preview(
      'tenant-1',
      'USD',
      'VES',
      ['frankfurter'],
      new Date('2026-11-24T12:00:00Z'),
    );

    expect(result).toEqual(
      expect.objectContaining({
        provider: 'frankfurter',
        providerName: 'Frankfurter',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 36.5,
        ageDays: 1,
        maxAgeDays: 7,
      }),
    );
    expect(repo.upsertCurrencyRate).not.toHaveBeenCalled();
  });

  it('skips stale quotes and uses the next provider', async () => {
    const openErApi = new OpenErApiProvider();
    jest.spyOn(openErApi, 'fetchQuote').mockResolvedValue({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      rate: 20,
      effectiveDate: new Date('2026-10-01T00:00:00Z'),
    });
    const frankfurter = new FrankfurterProvider();
    jest.spyOn(frankfurter, 'fetchQuote').mockResolvedValue({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      rate: 36.5,
      effectiveDate: new Date('2026-11-23T00:00:00Z'),
    });
    (repo.upsertCurrencyRate as jest.Mock).mockResolvedValue({ id: 'rate-1' });
    const service = new ExchangeRateSyncService(
      repo as LocalizationRepository,
      openErApi,
      frankfurter,
      prisma,
    );

    const result = await service.sync(
      'tenant-1',
      'USD',
      'VES',
      ['open-er-api', 'frankfurter'],
      new Date('2026-11-24T12:00:00Z'),
    );

    expect(result.provider).toBe('frankfurter');
    expect(result.attempts.some((attempt) => attempt.includes('open-er-api'))).toBe(true);
    expect(repo.upsertCurrencyRate).toHaveBeenCalledTimes(1);
  });

  it('reports why the selected first provider was replaced by a fallback', async () => {
    const frankfurter = new FrankfurterProvider();
    jest
      .spyOn(frankfurter, 'fetchQuote')
      .mockRejectedValue(new Error('Frankfurter no ofrece USD/VES'));
    const openErApi = new OpenErApiProvider();
    jest.spyOn(openErApi, 'fetchQuote').mockResolvedValue({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      rate: 922.5637,
      effectiveDate: new Date('2026-11-24T00:00:00Z'),
    });
    (repo.upsertCurrencyRate as jest.Mock).mockResolvedValue({ id: 'rate-1' });
    const service = new ExchangeRateSyncService(
      repo as LocalizationRepository,
      openErApi,
      frankfurter,
      prisma,
    );

    const result = await service.preview(
      'tenant-1',
      'USD',
      'VES',
      ['frankfurter', 'open-er-api'],
      new Date('2026-11-24T12:00:00Z'),
    );

    expect(result.provider).toBe('open-er-api');
    expect(result.attempts).toEqual([
      expect.stringContaining('frankfurter: Frankfurter no ofrece USD/VES'),
    ]);
    expect(repo.upsertCurrencyRate).not.toHaveBeenCalled();
  });

  it('fails when every provider returns a stale quote', async () => {
    const openErApi = new OpenErApiProvider();
    jest.spyOn(openErApi, 'fetchQuote').mockResolvedValue({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      rate: 20,
      effectiveDate: new Date('2026-10-01T00:00:00Z'),
    });
    const service = new ExchangeRateSyncService(
      repo as LocalizationRepository,
      openErApi,
      new FrankfurterProvider(),
      prisma,
    );

    await expect(
      service.preview('tenant-1', 'USD', 'VES', ['open-er-api'], new Date('2026-11-24T12:00:00Z')),
    ).rejects.toThrow(/vigente/);
    expect(repo.upsertCurrencyRate).not.toHaveBeenCalled();
  });

  it('rejects identical source and target currencies', async () => {
    const service = new ExchangeRateSyncService(
      repo as LocalizationRepository,
      new OpenErApiProvider(),
      new FrankfurterProvider(),
      prisma,
    );

    await expect(service.sync('tenant-1', 'USD', 'USD')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('does not call external providers when manual mode is configured', async () => {
    prisma.tenant.findUnique = jest.fn().mockResolvedValue({
      settings: { exchangeRateProviders: 'manual' },
    });
    const openErApi = new OpenErApiProvider();
    const openSpy = jest.spyOn(openErApi, 'fetchQuote');
    const service = new ExchangeRateSyncService(
      repo as LocalizationRepository,
      openErApi,
      new FrankfurterProvider(),
      prisma,
    );

    await expect(service.sync('tenant-1', 'USD', 'VES')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(openSpy).not.toHaveBeenCalled();
  });
});
