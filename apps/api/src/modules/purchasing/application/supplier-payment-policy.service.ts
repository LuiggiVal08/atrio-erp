import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CurrencyConfigService } from '@/modules/localization/application/currency-config.service';

export const SUPPLIER_SETTLEMENT_MODES = [
  'SAME_AS_INVOICE',
  'BASE_CURRENCY',
  'ALTERNATE_CURRENCY',
] as const;
export type SupplierSettlementMode = (typeof SUPPLIER_SETTLEMENT_MODES)[number];

export const SUPPLIER_RATE_BASES = ['INVOICE_RATE', 'OFFICIAL_AT_PAYMENT'] as const;
export type SupplierRateBasis = (typeof SUPPLIER_RATE_BASES)[number];

export interface ResolvedSupplierPaymentPolicy {
  currency: string;
  settlementCurrency?: string;
  settlementMode: SupplierSettlementMode;
  rateBasis: SupplierRateBasis;
  appliesIgtf: boolean;
  requiresRateReason: boolean;
  isDefault: boolean;
}

export interface UpsertSupplierPaymentPolicyInput {
  currency: string;
  settlementCurrency?: string;
  settlementMode?: SupplierSettlementMode;
  rateBasis?: SupplierRateBasis;
  isEnabled?: boolean;
  appliesIgtf?: boolean;
  requiresRateReason?: boolean;
}

@Injectable()
export class SupplierPaymentPolicyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly currencies: CurrencyConfigService,
  ) {}

  async list(tenantId: string, partnerId: string) {
    await this.assertPartner(tenantId, partnerId);
    return this.prisma.partnerPaymentCurrency.findMany({
      where: { tenantId, partnerId },
      orderBy: [{ currency: 'asc' }, { settlementCurrency: 'asc' }],
    });
  }

  async upsert(tenantId: string, partnerId: string, input: UpsertSupplierPaymentPolicyInput) {
    await this.assertPartner(tenantId, partnerId);
    const currency = await this.currencies.assertCurrencyEnabled(tenantId, input.currency);
    const baseCurrency = await this.getBaseCurrency(tenantId);
    const settlementCurrency = await this.resolveSettlementCurrency(
      tenantId,
      input,
      currency,
      baseCurrency,
    );
    const settlementMode = this.deriveSettlementMode(
      settlementCurrency,
      currency,
      baseCurrency,
      input.settlementMode,
    );
    const rateBasis = input.rateBasis ?? this.defaultRateBasis(settlementMode);
    this.assertCombination(settlementMode, rateBasis);
    const paymentCurrency = settlementCurrency || currency;
    return this.prisma.partnerPaymentCurrency.upsert({
      where: {
        partnerId_currency_settlementCurrency: { partnerId, currency, settlementCurrency },
      },
      create: {
        tenantId,
        partnerId,
        currency,
        settlementCurrency,
        settlementMode,
        rateBasis,
        isEnabled: input.isEnabled ?? true,
        appliesIgtf: input.appliesIgtf ?? paymentCurrency !== baseCurrency,
        requiresRateReason: input.requiresRateReason ?? false,
      },
      update: {
        settlementMode,
        rateBasis,
        ...(input.isEnabled === undefined ? {} : { isEnabled: input.isEnabled }),
        ...(input.appliesIgtf === undefined ? {} : { appliesIgtf: input.appliesIgtf }),
        ...(input.requiresRateReason === undefined
          ? {}
          : { requiresRateReason: input.requiresRateReason }),
      },
    });
  }

  async remove(
    tenantId: string,
    partnerId: string,
    currencyInput: string,
    settlementCurrencyInput?: string,
  ) {
    await this.assertPartner(tenantId, partnerId);
    const currency = normalizeCurrency(currencyInput);
    if (!settlementCurrencyInput) {
      return this.prisma.partnerPaymentCurrency.deleteMany({
        where: { tenantId, partnerId, currency },
      });
    }
    const settlementCurrency = normalizeCurrency(settlementCurrencyInput);
    return this.prisma.partnerPaymentCurrency.deleteMany({
      where: { tenantId, partnerId, currency, settlementCurrency },
    });
  }

  async resolve(
    tenantId: string,
    partnerId: string,
    referenceCurrencyInput: string,
    paymentCurrencyInput?: string,
    branchId?: string | null,
  ): Promise<ResolvedSupplierPaymentPolicy> {
    const currency = await this.currencies.assertCurrencyEnabled(
      tenantId,
      referenceCurrencyInput,
      branchId,
    );
    const paymentCurrency = paymentCurrencyInput
      ? await this.currencies.assertCurrencyEnabled(tenantId, paymentCurrencyInput, branchId)
      : currency;
    const baseCurrency = await this.getBaseCurrency(tenantId);
    const rows = await this.prisma.partnerPaymentCurrency.findMany({
      where: { tenantId, partnerId, currency },
    });
    const now = new Date();
    const activeRows = rows.filter(
      (row) =>
        row.isEnabled &&
        (!row.validFrom || row.validFrom <= now) &&
        (!row.validTo || row.validTo > now),
    );
    const exact = activeRows.find((row) => row.settlementCurrency === paymentCurrency);
    const legacyAlternate = activeRows.find(
      (row) => row.settlementCurrency === '' && row.settlementMode === 'ALTERNATE_CURRENCY',
    );
    const row = exact ?? legacyAlternate;
    if (!row) {
      return {
        currency,
        settlementCurrency: currency,
        settlementMode: 'SAME_AS_INVOICE',
        rateBasis: 'INVOICE_RATE',
        appliesIgtf: currency !== baseCurrency,
        requiresRateReason: false,
        isDefault: true,
      };
    }
    const rowSettlementCurrency = row.settlementCurrency || paymentCurrency;
    const settlementMode = row.settlementCurrency
      ? this.deriveSettlementMode(rowSettlementCurrency, currency, baseCurrency)
      : (row.settlementMode as SupplierSettlementMode);
    const rateBasis = row.rateBasis as SupplierRateBasis;
    if (
      !SUPPLIER_SETTLEMENT_MODES.includes(settlementMode) ||
      !SUPPLIER_RATE_BASES.includes(rateBasis)
    ) {
      throw new BadRequestException('Invalid supplier payment policy');
    }
    this.assertCombination(settlementMode, rateBasis);
    return {
      currency,
      settlementCurrency: rowSettlementCurrency,
      settlementMode,
      rateBasis,
      appliesIgtf: row.appliesIgtf,
      requiresRateReason: row.requiresRateReason,
      isDefault: false,
    };
  }

  private async resolveSettlementCurrency(
    tenantId: string,
    input: UpsertSupplierPaymentPolicyInput,
    referenceCurrency: string,
    baseCurrency: string,
  ) {
    if (input.settlementCurrency?.trim()) {
      return this.currencies.assertCurrencyEnabled(tenantId, input.settlementCurrency);
    }
    if (input.settlementMode === 'BASE_CURRENCY') return baseCurrency;
    if (input.settlementMode === 'SAME_AS_INVOICE') return referenceCurrency;
    if (input.settlementMode === 'ALTERNATE_CURRENCY') return '';
    return referenceCurrency;
  }

  private deriveSettlementMode(
    settlementCurrency: string,
    referenceCurrency: string,
    baseCurrency: string,
    fallback?: SupplierSettlementMode,
  ): SupplierSettlementMode {
    if (settlementCurrency === referenceCurrency) return 'SAME_AS_INVOICE';
    if (settlementCurrency === baseCurrency) return 'BASE_CURRENCY';
    if (settlementCurrency) return 'ALTERNATE_CURRENCY';
    return fallback ?? 'ALTERNATE_CURRENCY';
  }

  private defaultRateBasis(settlementMode: SupplierSettlementMode): SupplierRateBasis {
    return settlementMode === 'SAME_AS_INVOICE' ? 'INVOICE_RATE' : 'OFFICIAL_AT_PAYMENT';
  }

  private assertCombination(settlementMode: string, rateBasis: string) {
    if (!SUPPLIER_SETTLEMENT_MODES.includes(settlementMode as SupplierSettlementMode)) {
      throw new BadRequestException(`Invalid settlement mode ${settlementMode}`);
    }
    if (!SUPPLIER_RATE_BASES.includes(rateBasis as SupplierRateBasis)) {
      throw new BadRequestException(`Invalid rate basis ${rateBasis}`);
    }
    if (settlementMode === 'SAME_AS_INVOICE' && rateBasis !== 'INVOICE_RATE') {
      throw new BadRequestException('SAME_AS_INVOICE requires INVOICE_RATE');
    }
    if (settlementMode !== 'SAME_AS_INVOICE' && rateBasis !== 'OFFICIAL_AT_PAYMENT') {
      throw new BadRequestException('Converted payments require OFFICIAL_AT_PAYMENT');
    }
  }

  private async assertPartner(tenantId: string, partnerId: string) {
    const partner = await this.prisma.partner.findFirst({
      where: { id: partnerId, tenantId },
      select: { id: true },
    });
    if (!partner) throw new NotFoundException('Partner not found');
  }

  private async getBaseCurrency(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { baseCurrency: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');
    return normalizeCurrency(tenant.baseCurrency);
  }
}
