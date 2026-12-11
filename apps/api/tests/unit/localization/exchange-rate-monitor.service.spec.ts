import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { NotificationsService } from '../../../src/modules/notifications/application/notifications.service';
import { ExchangeRateMonitorService } from '../../../src/modules/localization/application/exchange-rate-monitor.service';
import { ExchangeRateSyncService } from '../../../src/modules/localization/application/exchange-rate-sync.service';

describe('ExchangeRateMonitorService', () => {
  const prisma = {
    tenant: { findMany: jest.fn() },
    notification: { findFirst: jest.fn() },
    currencyRate: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      upsert: jest.fn(),
    },
  };
  const rates = { preview: jest.fn() };
  const notifications = { record: jest.fn() };
  const service = new ExchangeRateMonitorService(
    prisma as unknown as PrismaService,
    rates as unknown as ExchangeRateSyncService,
    notifications as unknown as NotificationsService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('notifies only when an enabled reference currency has a new or changed quote', async () => {
    prisma.tenant.findMany.mockResolvedValue([
      {
        id: 'tenant-1',
        baseCurrency: 'ves',
        settings: { exchangeRateProviders: 'automatic' },
        currencyConfigs: [
          { currency: 'USD' },
          { currency: 'EUR' },
          { currency: 'GBP' },
          { currency: 'VES' },
        ],
      },
      {
        id: 'tenant-manual',
        baseCurrency: 'VES',
        settings: { exchangeRateProviders: 'manual' },
        currencyConfigs: [{ currency: 'USD' }],
      },
    ]);
    rates.preview
      .mockResolvedValueOnce({
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 11,
        date: '2026-12-04T00:00:00.000Z',
        provider: 'open-er-api',
        providerName: 'Open ER API',
      })
      .mockResolvedValueOnce({
        fromCurrency: 'EUR',
        toCurrency: 'VES',
        rate: 2,
        date: '2026-12-04T00:00:00.000Z',
        provider: 'open-er-api',
        providerName: 'Open ER API',
      })
      .mockResolvedValueOnce({
        fromCurrency: 'GBP',
        toCurrency: 'VES',
        rate: 3,
        date: '2026-12-04T00:00:00.000Z',
        provider: 'open-er-api',
        providerName: 'Open ER API',
      });
    prisma.currencyRate.findFirst
      .mockResolvedValueOnce({ rate: 10, date: new Date('2026-12-03T00:00:00.000Z') })
      .mockResolvedValueOnce({ rate: 2, date: new Date('2026-12-03T00:00:00.000Z') })
      .mockResolvedValueOnce(null);
    prisma.notification.findFirst.mockResolvedValue(null);

    await service.checkAllTenants();

    expect(rates.preview).toHaveBeenCalledTimes(3);
    expect(rates.preview).toHaveBeenNthCalledWith(1, 'tenant-1', 'USD', 'VES');
    expect(rates.preview).toHaveBeenNthCalledWith(2, 'tenant-1', 'EUR', 'VES');
    expect(notifications.record).toHaveBeenCalledTimes(2);
    expect(notifications.record).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        tenantId: 'tenant-1',
        type: 'exchange-rate.updated',
        titleKey: 'localization.exchangeRateUpdated',
        params: expect.objectContaining({
          fromCurrency: 'USD',
          toCurrency: 'VES',
          previousRate: 10,
          rate: 11,
        }),
        actionRoute: '/localization/currency-rates',
      }),
    );
    expect(notifications.record).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        tenantId: 'tenant-1',
        type: 'exchange-rate.detected',
        titleKey: 'localization.exchangeRateDetected',
        params: expect.objectContaining({ fromCurrency: 'GBP', toCurrency: 'VES', rate: 3 }),
      }),
    );
    expect(prisma.currencyRate.findFirst).toHaveBeenCalledTimes(3);
    expect(prisma.tenant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deletedAt: null, status: 'active' },
      }),
    );
  });

  it('ignores stale provider quotes and continues after provider failures', async () => {
    prisma.tenant.findMany.mockResolvedValue([
      {
        id: 'tenant-1',
        baseCurrency: 'VES',
        settings: {},
        currencyConfigs: [{ currency: 'USD' }, { currency: 'EUR' }],
      },
    ]);
    rates.preview.mockRejectedValueOnce(new Error('provider unavailable')).mockResolvedValueOnce({
      fromCurrency: 'EUR',
      toCurrency: 'VES',
      rate: 2.5,
      date: '2026-12-02T00:00:00.000Z',
      provider: 'frankfurter',
      providerName: 'Frankfurter',
    });
    prisma.currencyRate.findFirst.mockResolvedValueOnce({
      rate: 2,
      date: new Date('2026-12-03T00:00:00.000Z'),
    });
    prisma.notification.findFirst.mockResolvedValue(null);

    await service.checkAllTenants();

    expect(prisma.currencyRate.findFirst).toHaveBeenCalledTimes(1);
    expect(notifications.record).not.toHaveBeenCalled();
    expect(rates.preview).toHaveBeenCalledTimes(2);
  });

  it('does not persist provider quotes into the currency-rate history', async () => {
    prisma.tenant.findMany.mockResolvedValue([
      {
        id: 'tenant-1',
        baseCurrency: 'VES',
        settings: {},
        currencyConfigs: [{ currency: 'USD' }],
      },
    ]);
    rates.preview.mockResolvedValue({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      rate: 11,
      date: '2026-12-04T00:00:00.000Z',
      provider: 'open-er-api',
      providerName: 'Open ER API',
    });
    prisma.currencyRate.findFirst.mockResolvedValue({
      rate: 10,
      date: new Date('2026-12-03T00:00:00.000Z'),
    });
    prisma.notification.findFirst.mockResolvedValue(null);

    await service.checkAllTenants();

    expect(notifications.record).toHaveBeenCalledTimes(1);
    expect(prisma.currencyRate.create).not.toHaveBeenCalled();
    expect(prisma.currencyRate.update).not.toHaveBeenCalled();
    expect(prisma.currencyRate.upsert).not.toHaveBeenCalled();
  });

  it('does not repeat yesterday’s alert when the quote remains unchanged', async () => {
    prisma.tenant.findMany.mockResolvedValue([
      {
        id: 'tenant-1',
        baseCurrency: 'VES',
        settings: {},
        currencyConfigs: [{ currency: 'USD' }],
      },
    ]);
    rates.preview.mockResolvedValue({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      rate: 11,
      date: '2026-12-04T00:00:00.000Z',
      provider: 'open-er-api',
      providerName: 'Open ER API',
    });
    prisma.notification.findFirst.mockResolvedValue({
      dedupeKey: 'exchange-rate:USD:VES:2026-12-03:11',
    });

    await service.checkAllTenants();

    expect(prisma.currencyRate.findFirst).not.toHaveBeenCalled();
    expect(notifications.record).not.toHaveBeenCalled();
  });

  it('falls back to saved rate history when last notification key is malformed', async () => {
    prisma.tenant.findMany.mockResolvedValue([
      {
        id: 'tenant-1',
        baseCurrency: 'VES',
        settings: {},
        currencyConfigs: [{ currency: 'USD' }],
      },
    ]);
    rates.preview.mockResolvedValue({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      rate: 11,
      date: '2026-12-04T00:00:00.000Z',
      provider: 'open-er-api',
      providerName: 'Open ER API',
    });
    prisma.notification.findFirst.mockResolvedValue({
      dedupeKey: 'exchange-rate:USD:VES:malformed',
    });
    prisma.currencyRate.findFirst.mockResolvedValue({
      rate: 10,
      date: new Date('2026-12-03T00:00:00.000Z'),
    });

    await expect(service.checkAllTenants()).resolves.toBeUndefined();

    expect(prisma.currencyRate.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'tenant-1', fromCurrency: 'USD', toCurrency: 'VES' },
      }),
    );
    expect(notifications.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'exchange-rate.updated',
        params: expect.objectContaining({ previousRate: 10, rate: 11 }),
      }),
    );
  });

  it('notifies when the rate changes back to the last saved value', async () => {
    prisma.tenant.findMany.mockResolvedValue([
      {
        id: 'tenant-1',
        baseCurrency: 'VES',
        settings: {},
        currencyConfigs: [{ currency: 'USD' }],
      },
    ]);
    rates.preview.mockResolvedValue({
      fromCurrency: 'USD',
      toCurrency: 'VES',
      rate: 10,
      date: '2026-12-04T00:00:00.000Z',
      provider: 'open-er-api',
      providerName: 'Open ER API',
    });
    prisma.notification.findFirst.mockResolvedValue({
      dedupeKey: 'exchange-rate:USD:VES:2026-12-03:11',
    });

    await service.checkAllTenants();

    expect(notifications.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'exchange-rate.updated',
        params: expect.objectContaining({ previousRate: 11, rate: 10 }),
      }),
    );
  });
});
