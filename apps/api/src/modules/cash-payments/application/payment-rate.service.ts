import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { LEGACY_VES_CODES, normalizeCurrency, roundCurrencyAmount } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CurrencyRateService } from '@/modules/localization/application/currency-rate.service';
import { CurrencyConfigService } from '@/modules/localization/application/currency-config.service';

const EPSILON = 0.000001;

interface RegisteredRate {
  id: string | null;
  rate: number;
}

export interface ResolvedPaymentRate {
  exchangeRate: number;
  currencyRateId: string | null;
  baseAmount: number;
  appliedDocumentAmount: number;
  baseCurrency: string;
  documentToBaseRate: number;
  igtfRate: number;
  igtfAmount: number;
  igtfBaseAmount: number;
  igtfDocumentAmount: number;
  rateReason?: string;
}

@Injectable()
export class PaymentRateService {
  constructor(
    private readonly currencyRates: CurrencyRateService,
    private readonly prisma: PrismaService,
    @Optional() private readonly currencies?: CurrencyConfigService,
  ) {}

  async resolve(input: {
    tenantId: string;
    amount: number;
    currency: string;
    documentCurrency: string;
    branchId?: string | null;
    exchangeRate?: number;
    currencyRateId?: string | null;
    rateReason?: string;
  }): Promise<ResolvedPaymentRate> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: input.tenantId },
      select: { baseCurrency: true, country: true },
    });
    const baseCurrency = normalizeCurrency(tenant?.baseCurrency ?? 'VES');
    const lineCurrency = normalizeCurrency(input.currency);
    const documentCurrency = normalizeCurrency(input.documentCurrency || baseCurrency);

    if (input.branchId && this.currencies) {
      await this.currencies.assertCurrencyEnabled(input.tenantId, lineCurrency, input.branchId);
    }

    const registered = lineCurrency === baseCurrency
      ? { id: null, rate: 1 }
      : input.currencyRateId
        ? await this.findRateById(input.tenantId, input.currencyRateId, lineCurrency, baseCurrency)
        : await this.findRate(input.tenantId, lineCurrency, baseCurrency);

    const submitted = input.exchangeRate;
    if (
      submitted !== undefined && submitted !== null
      && Math.abs(submitted - registered.rate) > EPSILON
      && !input.rateReason?.trim()
    ) {
      throw new BadRequestException(
        'La tasa enviada difiere de la tasa registrada; indique el motivo del ajuste (rateReason)',
      );
    }
    if (submitted !== undefined && submitted !== null && (!Number.isFinite(submitted) || submitted <= 0)) {
      throw new BadRequestException('La tasa debe ser mayor que cero');
    }

    const exchangeRate = submitted && submitted > 0 ? submitted : registered.rate;
    const paidAmount = roundCurrencyAmount(input.amount, lineCurrency);
    const baseAmount = roundCurrencyAmount(paidAmount * exchangeRate, baseCurrency);

    const rateToDocument = await this.rateBetween(
      input.tenantId, lineCurrency, documentCurrency, baseCurrency, exchangeRate,
    );
    const igtfRate = lineCurrency === baseCurrency
      ? 0
      : await this.findIgtfRate(input.tenantId, String(tenant?.country ?? '').toUpperCase());
    const igtfAmount = roundCurrencyAmount(paidAmount * igtfRate, lineCurrency);
    const igtfBaseAmount = roundCurrencyAmount(igtfAmount * exchangeRate, baseCurrency);
    const igtfDocumentAmount = roundCurrencyAmount(igtfAmount * rateToDocument, documentCurrency);
    const appliedDocumentAmount = Math.max(
      0,
      roundCurrencyAmount(
        roundCurrencyAmount(paidAmount * rateToDocument, documentCurrency) - igtfDocumentAmount,
        documentCurrency,
      ),
    );

    return {
      exchangeRate,
      currencyRateId: registered.id,
      baseAmount,
      appliedDocumentAmount,
      baseCurrency,
      documentToBaseRate: documentCurrency === baseCurrency
        ? 1
        : (await this.findRate(input.tenantId, documentCurrency, baseCurrency)).rate,
      igtfRate,
      igtfAmount,
      igtfBaseAmount,
      igtfDocumentAmount,
      ...(input.rateReason?.trim() ? { rateReason: input.rateReason.trim() } : {}),
    };
  }

  async convert(input: {
    tenantId: string;
    amount: number;
    fromCurrency: string;
    toCurrency: string;
  }): Promise<{ amount: number; exchangeRate: number; currencyRateId: string | null; rate: number }> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: input.tenantId },
      select: { baseCurrency: true },
    });
    const baseCurrency = normalizeCurrency(tenant?.baseCurrency ?? 'VES');
    const from = normalizeCurrency(input.fromCurrency);
    const to = normalizeCurrency(input.toCurrency);

    if (from === to) {
      const baseRate = from === baseCurrency
        ? { id: null, rate: 1 }
        : await this.findRate(input.tenantId, from, baseCurrency);
      return {
        amount: roundCurrencyAmount(input.amount, from),
        exchangeRate: baseRate.rate,
        currencyRateId: baseRate.id,
        rate: 1,
      };
    }

    const converted = await this.findRate(input.tenantId, from, to);
    const toBase = to === baseCurrency
      ? converted
      : await this.findRate(input.tenantId, to, baseCurrency);

    return {
      amount: roundCurrencyAmount(input.amount * converted.rate, to),
      exchangeRate: toBase.rate,
      currencyRateId: converted.id,
      rate: converted.rate,
    };
  }

  private async rateBetween(
    tenantId: string,
    from: string,
    to: string,
    baseCurrency: string,
    selectedRate: number,
  ): Promise<number> {
    if (from === to) return 1;
    if (to === baseCurrency) return selectedRate;
    try {
      const rate = await this.currencyRates.getRateAtDate(tenantId, from, to, new Date());
      return rate.rate;
    } catch (error) {
      if (!(error instanceof NotFoundException) || from !== baseCurrency) throw error;
      const inverse = await this.currencyRates.getRateAtDate(tenantId, to, from, new Date());
      return 1 / inverse.rate;
    }
  }

  private async findRate(tenantId: string, from: string, to: string): Promise<RegisteredRate> {
    try {
      const rate = await this.currencyRates.getRateAtDate(tenantId, from, to, new Date());
      return { id: rate.id, rate: rate.rate };
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      const inverse = await this.currencyRates.getRateAtDate(tenantId, to, from, new Date());
      return { id: inverse.id, rate: 1 / inverse.rate };
    }
  }

  private async findRateById(
    tenantId: string,
    id: string,
    from: string,
    to: string,
  ): Promise<RegisteredRate> {
    const rate = await this.prisma.currencyRate.findFirst({
      where: {
        id,
        tenantId,
        fromCurrency: { in: from === 'VES' ? [...LEGACY_VES_CODES] : [from] },
        toCurrency: { in: to === 'VES' ? [...LEGACY_VES_CODES] : [to] },
      },
    });
    if (!rate || !Number.isFinite(Number(rate.rate)) || Number(rate.rate) <= 0) {
      throw new BadRequestException('La tasa registrada seleccionada no es válida');
    }
    return { id: rate.id, rate: Number(rate.rate) };
  }

  private async findIgtfRate(tenantId: string, country: string): Promise<number> {
    const tax = await this.prisma.localizationTax?.findFirst({
      where: {
        tenantId,
        country,
        isActive: true,
        OR: [
          { type: { contains: 'IGTF', mode: 'insensitive' } },
          { name: { contains: 'IGTF', mode: 'insensitive' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
    const configured = Number(tax?.rate);
    if (!Number.isFinite(configured) || configured <= 0) return 0;
    return configured > 1 ? configured / 100 : configured;
  }
}
