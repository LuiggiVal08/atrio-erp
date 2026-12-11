import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizeCurrency } from '@/common/utils/currency';
import type { PartnerTaxRegime } from '@/core/business-partners/domain/partner.entity';
import { PrismaService } from '@/infrastructure/database/prisma.service';

export type PurchasingTaxType = string;

export interface PurchasingTaxInput {
  taxType: PurchasingTaxType;
  percentage: number;
  isWithholding?: boolean;
  base?: 'LINE' | 'IVA';
}

export interface PurchasingFiscalLineInput {
  quantity: number;
  unitCost: number;
  discountRate?: number;
  taxRate?: number;
  taxes?: PurchasingTaxInput[];
}

export interface PurchasingFiscalInput {
  tenantId: string;
  currency: string;
  lines: PurchasingFiscalLineInput[];
  withholdingsEnabled?: boolean;
  supplierContributorType?: string;
  supplierTaxRegime?: PartnerTaxRegime;
  globalDiscountRate?: number;
}

export interface PurchasingTaxDetail {
  taxType: PurchasingTaxType;
  baseImponible: Prisma.Decimal;
  percentage: Prisma.Decimal;
  amount: Prisma.Decimal;
  isWithholding: boolean;
}

export interface PurchasingFiscalLineResult {
  lineIndex: number;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  withholdingAmount: number;
  lineTotal: number;
  taxes: PurchasingTaxDetail[];
}

export interface PurchasingFiscalResult {
  country: string;
  subtotal: number;
  discountAmount: number;
  globalDiscountAmount: number;
  taxAmount: number;
  withholdingAmount: number;
  total: number;
  lines: PurchasingFiscalLineResult[];
}

const DEFAULT_VAT_RATE: Record<string, number> = {
  VE: 16,
  CO: 19,
  ES: 21,
  MX: 16,
  AR: 21,
  CL: 19,
};

const DECIMAL = Prisma.Decimal;
const ZERO = new DECIMAL(0);

function decimal(value: number | undefined, field: string): Prisma.Decimal {
  if (value == null) return ZERO;
  if (!Number.isFinite(value) || value < 0)
    throw new BadRequestException(`${field} must be a non-negative number`);
  return new DECIMAL(value);
}

function round2(value: Prisma.Decimal): number {
  return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toNumber();
}

function round2Decimal(value: Prisma.Decimal): Prisma.Decimal {
  return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

function round4(value: Prisma.Decimal): Prisma.Decimal {
  return value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
}

@Injectable()
export class PurchasingFiscalService {
  constructor(private readonly prisma: PrismaService) {}

  async calculate(input: PurchasingFiscalInput): Promise<PurchasingFiscalResult> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: input.tenantId },
      select: { country: true, settings: true },
    });
    const country = String(tenant?.country ?? 'VE').toUpperCase();
    const settings = (tenant?.settings ?? {}) as {
      purchasing?: { vatRates?: Record<string, number>; withholdingRates?: Record<string, number> };
      vatRates?: Record<string, number>;
      withholdingRates?: Record<string, number>;
    };
    const purchasingSettings = settings.purchasing ?? settings;
    const vatRate = Number(
      purchasingSettings.vatRates?.[country] ?? DEFAULT_VAT_RATE[country] ?? 0,
    );
    const resolvedWithholdingRates = { ...(purchasingSettings.withholdingRates ?? {}) };
    if (resolvedWithholdingRates.IGTF == null) {
      const igftTax = await this.prisma.localizationTax?.findFirst({
        where: {
          tenantId: input.tenantId,
          country,
          isActive: true,
          OR: [
            { type: { contains: 'IGTF', mode: 'insensitive' } },
            { name: { contains: 'IGTF', mode: 'insensitive' } },
          ],
        },
        orderBy: { createdAt: 'desc' },
      });
      const configured = Number(igftTax?.rate);
      resolvedWithholdingRates.IGTF =
        Number.isFinite(configured) && configured > 0
          ? configured > 1
            ? configured
            : configured * 100
          : 0;
    }
    const supplierContributorType = input.supplierTaxRegime
      ? input.supplierTaxRegime.toLowerCase()
      : input.supplierContributorType;

    const lines = input.lines.map((line, lineIndex) =>
      this.calculateLine({
        line,
        lineIndex,
        country,
        currency: input.currency,
        defaultVatRate: vatRate,
        withholdingRates: resolvedWithholdingRates,
        withholdingsEnabled: input.withholdingsEnabled,
        supplierContributorType,
      }),
    );

    const sum = (pick: (line: PurchasingFiscalLineResult) => number) =>
      round2(lines.reduce((total, line) => total.add(pick(line)), ZERO));
    const lineDiscountAmount = sum((line) => line.discountAmount);
    const netBase = round2Decimal(
      lines.reduce((total, line) => total.add(line.subtotal).minus(line.discountAmount), ZERO),
    );
    const globalDiscountRate = decimal(input.globalDiscountRate, 'globalDiscountRate');
    if (globalDiscountRate.gt(100))
      throw new BadRequestException('globalDiscountRate must be between 0 and 100');
    const globalDiscountAmount = round2(netBase.mul(globalDiscountRate).div(100));
    const reductionRatio = netBase.isZero() ? ZERO : new DECIMAL(globalDiscountAmount).div(netBase);
    const taxFactor = new DECIMAL(1).minus(reductionRatio);
    const taxAmount = round2(new DECIMAL(sum((line) => line.taxAmount)).mul(taxFactor));
    const withholdingAmount = round2(
      new DECIMAL(sum((line) => line.withholdingAmount)).mul(taxFactor),
    );
    const total = round2(
      netBase.minus(globalDiscountAmount).add(taxAmount).minus(withholdingAmount),
    );

    return {
      country,
      subtotal: sum((line) => line.subtotal),
      discountAmount: round2(new DECIMAL(lineDiscountAmount).add(globalDiscountAmount)),
      globalDiscountAmount,
      taxAmount,
      withholdingAmount,
      total,
      lines,
    };
  }

  private calculateLine(args: {
    line: PurchasingFiscalLineInput;
    lineIndex: number;
    country: string;
    currency: string;
    defaultVatRate: number;
    withholdingRates: Record<string, number>;
    withholdingsEnabled?: boolean;
    supplierContributorType?: string;
  }): PurchasingFiscalLineResult {
    const { line, country, currency } = args;
    const quantity = decimal(line.quantity, 'quantity');
    const unitCost = decimal(line.unitCost, 'unitCost');
    const discountRate = decimal(line.discountRate, 'discountRate');
    const gross = quantity.mul(unitCost);
    const discountAmount = gross.mul(discountRate).div(100);
    const taxableBase = gross.minus(discountAmount);

    const explicitTaxes = line.taxes?.length ? line.taxes : undefined;
    const taxes: PurchasingTaxInput[] = explicitTaxes
      ? [...explicitTaxes]
      : [{ taxType: 'IVA_DEBIT', percentage: line.taxRate ?? args.defaultVatRate }];

    if (!explicitTaxes) {
      taxes.push(
        ...this.defaultWithholdings({
          country,
          currency,
          vatPercentage: line.taxRate ?? args.defaultVatRate,
          withholdingRates: args.withholdingRates,
          withholdingsEnabled: args.withholdingsEnabled,
          supplierContributorType: args.supplierContributorType,
        }),
      );
    }

    for (const tax of taxes) {
      const percentage = decimal(tax.percentage, 'tax percentage');
      if (percentage.gt(100))
        throw new BadRequestException('tax percentage must be between 0 and 100');
    }

    const ivaAmount = taxes
      .filter((tax) => tax.taxType === 'IVA_DEBIT' && !tax.isWithholding)
      .reduce((total, tax) => total.add(round4(taxableBase.mul(tax.percentage).div(100))), ZERO);

    const details = taxes.map<PurchasingTaxDetail>((tax) => {
      const isWithholding = tax.isWithholding ?? false;
      const baseAmount = tax.base === 'IVA' ? ivaAmount : taxableBase;
      const amount = round4(baseAmount.mul(tax.percentage).div(100));
      return {
        taxType: tax.taxType,
        baseImponible: round2Decimal(baseAmount),
        percentage: round4(new DECIMAL(tax.percentage)),
        amount,
        isWithholding,
      };
    });

    const taxAmount = details
      .filter((tax) => !tax.isWithholding)
      .reduce((total, tax) => total.add(tax.amount), ZERO);
    const withholdingAmount = details
      .filter((tax) => tax.isWithholding)
      .reduce((total, tax) => total.add(tax.amount), ZERO);

    return {
      lineIndex: args.lineIndex,
      subtotal: round2(gross),
      discountAmount: round2(discountAmount),
      taxAmount: round2(taxAmount),
      withholdingAmount: round2(withholdingAmount),
      lineTotal: round2(taxableBase.add(taxAmount).minus(withholdingAmount)),
      taxes: details,
    };
  }

  private defaultWithholdings(args: {
    country: string;
    currency: string;
    vatPercentage: number;
    withholdingRates: Record<string, number>;
    withholdingsEnabled?: boolean;
    supplierContributorType?: string;
  }): PurchasingTaxInput[] {
    const contributor = args.supplierContributorType?.toLowerCase();
    const override = (key: string, fallback: number) => {
      const value = args.withholdingRates[key];
      if (value == null) return fallback;
      if (!Number.isFinite(value) || value < 0 || value > 100) {
        throw new BadRequestException(`Invalid withholding rate for ${key}`);
      }
      return value;
    };

    switch (args.country) {
      case 'VE': {
        const taxes: PurchasingTaxInput[] = [];
        const igftPercentage = override('IGTF', 0);
        if (normalizeCurrency(args.currency) !== 'VES' && igftPercentage > 0) {
          taxes.push({
            taxType: 'IGTF',
            percentage: igftPercentage,
            isWithholding: true,
          });
        }
        if (contributor === 'special' || contributor === 'public' || args.withholdingsEnabled) {
          const rate = contributor === 'public' ? 100 : override('RETE_IVA', 75);
          taxes.push({
            taxType: 'RETE_IVA',
            percentage: contributor === 'public' ? 100 : rate,
            isWithholding: true,
            base: 'IVA',
          });
        }
        if (!Number.isFinite(args.vatPercentage)) throw new BadRequestException('Invalid VAT rate');
        return taxes;
      }
      case 'CO':
        if (!args.withholdingsEnabled) return [];
        return [
          {
            taxType: 'RETE_IVA',
            percentage: override('RETE_IVA', 15),
            isWithholding: true,
            base: 'IVA',
          },
          { taxType: 'RETE_FUENTE', percentage: override('RETE_FUENTE', 2.5), isWithholding: true },
          { taxType: 'RETE_ICA', percentage: override('RETE_ICA', 0.66), isWithholding: true },
        ];
      case 'ES':
        if (!args.withholdingsEnabled && contributor !== 'professional') return [];
        return [{ taxType: 'IRPF', percentage: override('IRPF', 15), isWithholding: true }];
      case 'MX':
        if (!args.withholdingsEnabled) return [];
        return [{ taxType: 'ISR', percentage: override('ISR', 10), isWithholding: true }];
      case 'AR':
        if (!args.withholdingsEnabled) return [];
        return [
          { taxType: 'GANANCIAS', percentage: override('GANANCIAS', 6), isWithholding: true },
        ];
      case 'CL':
        if (!args.withholdingsEnabled) return [];
        return [
          { taxType: 'RETENCION', percentage: override('RETENCION', 10), isWithholding: true },
        ];
      default:
        return [];
    }
  }
}
