import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '@/infrastructure/database/prisma.service';
import type { LocalizationRepository } from '@/modules/localization/domain/localization.repository.interface';

export interface PurchasingFxResult {
  baseCurrency: string;
  exchangeRate: Prisma.Decimal;
  officialRate: Prisma.Decimal | null;
  rateVariancePct: Prisma.Decimal | null;
  rateSource: 'BASE' | 'OFFICIAL' | 'MANUAL';
  rateFrozenAt: Date;
  rateReason: string | null;
  approvedByUserId: string | null;
  requiresAudit: boolean;
  thresholdPct: Prisma.Decimal;
  exceedsThreshold: boolean;
  pricingRateSource: string | null;
}

@Injectable()
export class PurchasingFxService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject('LocalizationRepository') private readonly localization: LocalizationRepository,
  ) {}

  async resolve(params: {
    tenantId: string;
    currency: string;
    manualRate?: number;
    rateReason?: string;
    approvedByUserId?: string | null;
  }): Promise<PurchasingFxResult> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: params.tenantId } });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const settings = (tenant.settings ?? {}) as Record<string, any>;
    const configuredThreshold =
      settings.purchasing?.rateVarianceThresholdPct ?? settings.rateVarianceThresholdPct ?? 5;
    const thresholdPct = new Prisma.Decimal(configuredThreshold);
    if (thresholdPct.isNegative())
      throw new BadRequestException('FX variance threshold must not be negative');

    const currency = params.currency.toUpperCase();
    const baseCurrency = tenant.baseCurrency.toUpperCase();
    const rateFrozenAt = new Date();

    if (currency === baseCurrency) {
      return {
        baseCurrency,
        exchangeRate: new Prisma.Decimal(1),
        officialRate: null,
        rateVariancePct: new Prisma.Decimal(0),
        rateSource: 'BASE',
        rateFrozenAt,
        rateReason: null,
        approvedByUserId: null,
        requiresAudit: false,
        thresholdPct,
        exceedsThreshold: false,
        pricingRateSource: tenant.pricingRateSource ?? null,
      };
    }

    const official = await this.localization.findRateAtDate(
      params.tenantId,
      currency,
      baseCurrency,
      rateFrozenAt,
    );
    const officialRate = official ? new Prisma.Decimal(official.rate) : null;

    if (params.manualRate == null) {
      if (!officialRate || officialRate.isZero()) {
        throw new BadRequestException(`No official exchange rate for ${currency}→${baseCurrency}`);
      }
      return {
        baseCurrency,
        exchangeRate: officialRate,
        officialRate,
        rateVariancePct: new Prisma.Decimal(0),
        rateSource: 'OFFICIAL',
        rateFrozenAt,
        rateReason: null,
        approvedByUserId: null,
        requiresAudit: false,
        thresholdPct,
        exceedsThreshold: false,
        pricingRateSource: tenant.pricingRateSource ?? null,
      };
    }

    const reason = params.rateReason?.trim();
    if (!reason)
      throw new BadRequestException('rateReason is required when manualRate is provided');
    const approvedByUserId = params.approvedByUserId?.trim();
    if (!approvedByUserId)
      throw new BadRequestException('approvedByUserId is required when manualRate is provided');

    const manualRate = new Prisma.Decimal(params.manualRate);
    if (!manualRate.isFinite() || manualRate.isZero() || manualRate.isNegative()) {
      throw new BadRequestException('manualRate must be greater than zero');
    }

    const variance =
      officialRate && !officialRate.isZero()
        ? manualRate.minus(officialRate).abs().div(officialRate).times(100)
        : null;

    return {
      baseCurrency,
      exchangeRate: manualRate,
      officialRate,
      rateVariancePct: variance,
      rateSource: 'MANUAL',
      rateFrozenAt,
      rateReason: reason,
      approvedByUserId,
      requiresAudit: true,
      thresholdPct,
      exceedsThreshold: variance ? variance.gt(thresholdPct) : true,
      pricingRateSource: tenant.pricingRateSource ?? null,
    };
  }
}
