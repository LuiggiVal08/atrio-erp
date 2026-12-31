import { Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';
import { NotificationsService } from '@/modules/notifications/application/notifications.service';

import { ExchangeRateSyncService } from './exchange-rate-sync.service';

interface TenantRateConfig {
  id: string;
  baseCurrency: string;
  settings: unknown;
  currencyConfigs: Array<{ currency: string }>;
}

@Injectable()
export class ExchangeRateMonitorService {
  private readonly logger = new Logger(ExchangeRateMonitorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rates: ExchangeRateSyncService,
    private readonly notifications: NotificationsService,
  ) {}

  async checkAllTenants(): Promise<void> {
    const tenants = (await this.prisma.tenant.findMany({
      where: { deletedAt: null, status: 'active' },
      select: {
        id: true,
        baseCurrency: true,
        settings: true,
        currencyConfigs: {
          where: { isEnabled: true },
          select: { currency: true },
        },
      },
    })) as TenantRateConfig[];

    let pairsChecked = 0;
    let notificationsCreated = 0;
    let providerFailures = 0;

    for (const tenant of tenants) {
      if (this.isManualOnly(tenant.settings)) continue;

      const baseCurrency = tenant.baseCurrency.toUpperCase();
      const referenceCurrencies = tenant.currencyConfigs
        .map(({ currency }) => currency.toUpperCase())
        .filter((currency) => currency !== baseCurrency);

      for (const fromCurrency of referenceCurrencies) {
        let quote: Awaited<ReturnType<ExchangeRateSyncService['preview']>>;
        try {
          quote = await this.rates.preview(tenant.id, fromCurrency, baseCurrency);
          pairsChecked += 1;
        } catch (error) {
          providerFailures += 1;
          this.logger.warn(
            `Rate check failed for tenant ${tenant.id}, ${fromCurrency}/${baseCurrency}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
          continue;
        }

        const dedupePrefix = `exchange-rate:${fromCurrency}:${baseCurrency}:`;
        let lastNotification = await this.prisma.notification.findFirst({
          where: { tenantId: tenant.id, dedupeKey: { startsWith: dedupePrefix } },
          orderBy: { createdAt: 'desc' },
          select: { dedupeKey: true },
        });
        const quoteDate = new Date(quote.date);
        let hasSavedRate = false;
        let previousRate: number | undefined;
        if (lastNotification) {
          const previousObservation = lastNotification.dedupeKey
            .slice(dedupePrefix.length)
            .split(':');
          const previousDate = new Date(`${previousObservation[0]}T00:00:00.000Z`);
          const lastObservedRate = Number(previousObservation[1]);
          if (
            previousObservation.length !== 2 ||
            Number.isNaN(previousDate.getTime()) ||
            !Number.isFinite(lastObservedRate)
          ) {
            this.logger.warn(
              `Invalid exchange-rate notification key; falling back to saved rates: ${lastNotification.dedupeKey}`,
            );
            lastNotification = null;
          } else {
            previousRate = lastObservedRate;
            if (quoteDate < previousDate || quote.rate === lastObservedRate) continue;
          }
        }
        if (!lastNotification) {
          const previous = await this.prisma.currencyRate.findFirst({
            where: { tenantId: tenant.id, fromCurrency, toCurrency: baseCurrency },
            orderBy: { date: 'desc' },
            select: { rate: true, date: true },
          });
          hasSavedRate = Boolean(previous);
          previousRate = previous?.rate != null ? Number(previous?.rate) : undefined;
          if (
            previous &&
            (quoteDate < previous.date || Number(quote.rate) === Number(previous.rate))
          )
            continue;
        }

        const detected = !lastNotification && !hasSavedRate;
        await this.notifications.record({
          tenantId: tenant.id,
          category: 'SYSTEM',
          type: detected ? 'exchange-rate.detected' : 'exchange-rate.updated',
          titleKey: detected
            ? 'localization.exchangeRateDetected'
            : 'localization.exchangeRateUpdated',
          params: {
            fromCurrency,
            toCurrency: baseCurrency,
            ...(previousRate === undefined ? {} : { previousRate }),
            rate: quote.rate,
            provider: quote.providerName,
          },
          actionRoute: '/localization/currency-rates',
          dedupeKey: `exchange-rate:${fromCurrency}:${baseCurrency}:${quote.date.slice(0, 10)}:${quote.rate}`,
          severity: 'INFO',
        });
        notificationsCreated += 1;
      }
    }

    this.logger.log(
      `Daily rate check completed: ${pairsChecked} pairs checked, ${notificationsCreated} notifications, ${providerFailures} provider failures`,
    );
  }

  private isManualOnly(settings: unknown): boolean {
    return Boolean(
      settings &&
      typeof settings === 'object' &&
      'exchangeRateProviders' in settings &&
      settings.exchangeRateProviders === 'manual',
    );
  }
}
