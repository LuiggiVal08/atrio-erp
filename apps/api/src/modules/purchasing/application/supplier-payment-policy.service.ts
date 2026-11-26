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
  settlementMode: SupplierSettlementMode;
  rateBasis: SupplierRateBasis;
  appliesIgtf: boolean;
  requiresRateReason: boolean;
  isDefault: boolean;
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
      orderBy: { currency: 'asc' },
    });
  }

  async upsert(
    tenantId: string,
    partnerId: string,
    input: {
      currency: string;
      settlementMode: SupplierSettlementMode;
      rateBasis: SupplierRateBasis;
      isEnabled?: boolean;
      appliesIgtf?: boolean;
      requiresRateReason?: boolean;
    },
  ) {
    await this.assertPartner(tenantId, partnerId);
    const currency = await this.currencies.assertCurrencyEnabled(tenantId, input.currency);
    this.assertCombination(input.settlementMode, input.rateBasis);
    return this.prisma.partnerPaymentCurrency.upsert({
      where: { partnerId_currency: { partnerId, currency } },
      create: {
        tenantId,
        partnerId,
        currency,
        settlementMode: input.settlementMode,
        rateBasis: input.rateBasis,
        isEnabled: input.isEnabled ?? true,
        appliesIgtf: input.appliesIgtf ?? currency !== (await this.getBaseCurrency(tenantId)),
        requiresRateReason: input.requiresRateReason ?? false,
      },
      update: {
        settlementMode: input.settlementMode,
        rateBasis: input.rateBasis,
        ...(input.isEnabled === undefined ? {} : { isEnabled: input.isEnabled }),
        ...(input.appliesIgtf === undefined ? {} : { appliesIgtf: input.appliesIgtf }),
        ...(input.requiresRateReason === undefined ? {} : { requiresRateReason: input.requiresRateReason }),
      },
    });
  }

  async remove(tenantId: string, partnerId: string, currencyInput: string) {
    await this.assertPartner(tenantId, partnerId);
    const currency = normalizeCurrency(currencyInput);
    return this.prisma.partnerPaymentCurrency.deleteMany({ where: { tenantId, partnerId, currency } });
  }

  async resolve(
    tenantId: string,
    partnerId: string,
    currencyInput: string,
    branchId?: string | null,
  ): Promise<ResolvedSupplierPaymentPolicy> {
    const currency = await this.currencies.assertCurrencyEnabled(tenantId, currencyInput, branchId);
    const row = await this.prisma.partnerPaymentCurrency.findUnique({
      where: { partnerId_currency: { partnerId, currency } },
    });
    const now = new Date();
    const active = row?.isEnabled &&
      (!row.validFrom || row.validFrom <= now) &&
      (!row.validTo || row.validTo > now);
    if (!active || !row) {
      return {
        currency,
        settlementMode: 'SAME_AS_INVOICE',
        rateBasis: 'INVOICE_RATE',
        appliesIgtf: currency !== (await this.getBaseCurrency(tenantId)),
        requiresRateReason: false,
        isDefault: true,
      };
    }
    const settlementMode = row.settlementMode as SupplierSettlementMode;
    const rateBasis = row.rateBasis as SupplierRateBasis;
    if (!SUPPLIER_SETTLEMENT_MODES.includes(settlementMode) || !SUPPLIER_RATE_BASES.includes(rateBasis)) {
      throw new BadRequestException('Invalid supplier payment policy');
    }
    this.assertCombination(settlementMode, rateBasis);
    return {
      currency,
      settlementMode,
      rateBasis,
      appliesIgtf: row.appliesIgtf,
      requiresRateReason: row.requiresRateReason,
      isDefault: false,
    };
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
