import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import { LocalizationRepository } from '../domain/localization.repository.interface';
import { ConfigurableExchangeRateProvider } from './configurable-exchange-rate-provider';
import { ExchangeRateProvider, ExchangeRateQuote } from './exchange-rate-provider.interface';
import { FrankfurterProvider } from './frankfurter-provider';
import { OpenErApiProvider } from './open-er-api-provider';

const MAX_QUOTE_AGE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ExchangeRateQuoteResult {
  provider: string;
  providerName: string;
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  date: string;
  ageDays: number;
  maxAgeDays: number;
  attempts: string[];
}

export interface ExchangeRatePreviewResult extends ExchangeRateQuoteResult {}
export interface ExchangeRateSyncResult extends ExchangeRateQuoteResult {}

interface ResolvedQuote {
  quote: ExchangeRateQuote;
  date: Date;
  result: ExchangeRateQuoteResult;
}

@Injectable()
export class ExchangeRateSyncService {
  private readonly providers: ExchangeRateProvider[];

  constructor(
    @Inject('LocalizationRepository') private readonly repo: LocalizationRepository,
    openErApiProvider: OpenErApiProvider,
    frankfurterProvider: FrankfurterProvider,
    private readonly prisma: PrismaService,
  ) {
    this.providers = [openErApiProvider, frankfurterProvider];
  }

  async preview(
    tenantId: string,
    fromCurrency: string,
    toCurrency: string,
    providerIds?: string[],
    now: Date = new Date(),
  ): Promise<ExchangeRatePreviewResult> {
    return (await this.resolveQuote(tenantId, fromCurrency, toCurrency, providerIds, now)).result;
  }

  async sync(
    tenantId: string,
    fromCurrency: string,
    toCurrency: string,
    providerIds?: string[],
    now: Date = new Date(),
  ): Promise<ExchangeRateSyncResult> {
    const resolved = await this.resolveQuote(tenantId, fromCurrency, toCurrency, providerIds, now);
    await this.repo.upsertCurrencyRate({
      tenantId,
      fromCurrency: resolved.quote.fromCurrency,
      toCurrency: resolved.quote.toCurrency,
      rate: resolved.quote.rate,
      date: resolved.date,
      source: 'sync',
      provider: resolved.result.provider,
    });
    return resolved.result;
  }

  private async resolveQuote(
    tenantId: string,
    fromCurrency: string,
    toCurrency: string,
    providerIds: string[] | undefined,
    now: Date,
  ): Promise<ResolvedQuote> {
    const from = fromCurrency?.trim().toUpperCase();
    const to = toCurrency?.trim().toUpperCase();
    if (!from || !to) {
      throw new BadRequestException('Debe indicar las monedas de origen y destino');
    }
    if (from === to) {
      throw new BadRequestException('Las monedas de origen y destino deben ser diferentes');
    }

    const providers = await this.resolveProviders(tenantId, providerIds);
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const errors: string[] = [];

    for (const provider of providers) {
      try {
        const quote = await provider.fetchQuote(from, to);
        const date = new Date(
          Date.UTC(
            quote.effectiveDate.getUTCFullYear(),
            quote.effectiveDate.getUTCMonth(),
            quote.effectiveDate.getUTCDate(),
          ),
        );
        const ageDays = Math.round((today.getTime() - date.getTime()) / DAY_MS);
        if (ageDays > MAX_QUOTE_AGE_DAYS || ageDays < -1) {
          errors.push(
            `${provider.id}: cotización del ${date.toISOString().slice(0, 10)} (${ageDays} días)`,
          );
          continue;
        }

        return {
          quote,
          date,
          result: {
            provider: provider.id,
            providerName: provider.name,
            fromCurrency: quote.fromCurrency,
            toCurrency: quote.toCurrency,
            rate: quote.rate,
            date: date.toISOString(),
            ageDays,
            maxAgeDays: MAX_QUOTE_AGE_DAYS,
            attempts: [...errors],
          },
        };
      } catch (error) {
        errors.push(
          `${provider.id}: ${error instanceof Error ? error.message : 'error desconocido'}`,
        );
      }
    }

    throw new ServiceUnavailableException({
      message: `Ningún proveedor devolvió una tasa vigente (máximo ${MAX_QUOTE_AGE_DAYS} días)`,
      attempts: errors,
    });
  }

  private async resolveProviders(
    tenantId: string,
    providerIds?: string[],
  ): Promise<ExchangeRateProvider[]> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });
    const settings =
      tenant?.settings && typeof tenant.settings === 'object'
        ? (tenant.settings as Record<string, unknown>)
        : {};
    const customProviders = this.readCustomProviders(settings);
    let selectedIds = providerIds?.length ? providerIds : undefined;

    if (!selectedIds) {
      const configuredChain = settings.exchangeRateProviders;
      if (configuredChain === 'manual') {
        throw new BadRequestException(
          'La actualización automática está desactivada; registra la tasa manualmente',
        );
      }
      if (configuredChain === 'open-er-api') {
        selectedIds = ['open-er-api', 'frankfurter'];
      } else if (configuredChain === 'frankfurter') {
        selectedIds = ['frankfurter', 'open-er-api'];
      } else if (configuredChain === 'custom') {
        selectedIds = customProviders.map((provider) => provider.id);
      }
      if (!selectedIds?.length && customProviders.length) {
        selectedIds = customProviders.map((provider) => provider.id);
      }
    }
    selectedIds ??= this.providers.map((provider) => provider.id);

    const allProviders = [...this.providers, ...customProviders];
    const providers = selectedIds
      .map((id) => allProviders.find((provider) => provider.id === id))
      .filter((provider): provider is ExchangeRateProvider => Boolean(provider));

    if (!providers.length) {
      throw new BadRequestException('No hay proveedores de tasa configurados');
    }
    return providers;
  }

  private readCustomProviders(settings: Record<string, unknown>): ExchangeRateProvider[] {
    const config = settings.exchangeRateProviderConfig;
    if (!config || typeof config !== 'object') return [];
    const providers = (config as { providers?: unknown }).providers;
    if (!Array.isArray(providers)) return [];

    return providers
      .filter(
        (provider): provider is Record<string, unknown> =>
          Boolean(provider) && typeof provider === 'object',
      )
      .filter((provider) => provider.enabled !== false)
      .flatMap((provider): ExchangeRateProvider[] => {
        const id = String(provider.id || '').trim();
        const name = String(provider.name || '').trim();
        const urlTemplate = String(provider.urlTemplate || '').trim();
        const ratePath = String(provider.ratePath || '').trim();
        if (!id || !name || !urlTemplate || !ratePath) return [];
        return [
          new ConfigurableExchangeRateProvider({
            id,
            name,
            urlTemplate,
            ratePath,
            datePath: provider.datePath ? String(provider.datePath) : undefined,
            apiKeyHeader: provider.apiKeyHeader ? String(provider.apiKeyHeader) : undefined,
            apiKey: provider.apiKey ? String(provider.apiKey) : undefined,
          }),
        ];
      });
  }
}
