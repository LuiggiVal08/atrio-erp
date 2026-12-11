import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import {
  SUPPORTED_CURRENCY_CODES,
  isKnownCurrency,
  normalizeCurrency,
} from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

const DENOMINATION_SEEDS: Record<string, number[]> = {
  USD: [100, 50, 20, 10, 5, 2, 1],
  VES: [500, 200, 100, 50, 20, 10, 5, 1, 0.5],
  EUR: [500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1],
  COP: [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50],
  ARS: [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10],
  PAB: [100, 50, 20, 10, 5, 2, 1],
  MXN: [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1],
  BRL: [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.25, 0.1, 0.05],
};

export interface EffectiveCurrency {
  currency: string;
  isBase: boolean;
  isEnabled: boolean;
  displayOrder: number;
}

export interface PricingCurrency {
  baseCurrency: string;
  currency: string;
  source: 'base' | 'tenant' | 'branch';
}

export interface UpdatePricingCurrencyInput {
  currency?: string | null;
  branchId?: string | null;
}

@Injectable()
export class CurrencyConfigService {
  constructor(private readonly prisma: PrismaService) {}

  async listTenantCurrencies(tenantId: string) {
    const [tenant, rows] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { baseCurrency: true },
      }),
      this.prisma.tenantCurrency.findMany({ where: { tenantId } }),
    ]);
    if (!tenant) throw new NotFoundException('Tenant not found');
    const baseCurrency = normalizeCurrency(tenant.baseCurrency);
    const rowByCurrency = new Map(
      rows.map((row) => [normalizeCurrency(row.currency), row] as const),
    );
    const codes = new Set<string>([...SUPPORTED_CURRENCY_CODES, baseCurrency]);
    return [...codes]
      .map((currency, index) => {
        const row = rowByCurrency.get(currency);
        const isBase = currency === baseCurrency;
        return {
          id: row?.id ?? `supported-${currency}`,
          tenantId,
          currency,
          isBase,
          isEnabled: isBase || row?.isEnabled === true,
          displayOrder: isBase ? 0 : (row?.displayOrder ?? 10 + index),
        };
      })
      .sort(
        (left, right) =>
          Number(right.isBase) - Number(left.isBase) ||
          left.displayOrder - right.displayOrder ||
          left.currency.localeCompare(right.currency),
      );
  }

  async listEffectiveCurrencies(
    tenantId: string,
    branchId?: string | null,
  ): Promise<EffectiveCurrency[]> {
    const rows = await this.listTenantCurrencies(tenantId);
    const byCurrency = new Map<string, EffectiveCurrency>(
      rows.map((row) => [
        normalizeCurrency(row.currency),
        {
          currency: normalizeCurrency(row.currency),
          isBase: row.isBase,
          isEnabled: row.isBase || row.isEnabled,
          displayOrder: row.displayOrder,
        },
      ]),
    );
    if (branchId) {
      const overrides = await this.prisma.branchCurrency.findMany({
        where: { tenantId, branchId },
        select: { currency: true, isEnabled: true },
      });
      for (const override of overrides) {
        const currency = normalizeCurrency(override.currency);
        const current = byCurrency.get(currency);
        if (override.isEnabled) {
          byCurrency.set(currency, {
            currency,
            isBase: current?.isBase ?? false,
            isEnabled: true,
            displayOrder: current?.displayOrder ?? 10,
          });
        } else if (current) {
          byCurrency.set(currency, { ...current, isEnabled: current.isBase || false });
        }
      }
    }
    return [...byCurrency.values()].sort(
      (left, right) =>
        Number(right.isBase) - Number(left.isBase) ||
        left.displayOrder - right.displayOrder ||
        left.currency.localeCompare(right.currency),
    );
  }

  async resolveReferenceCurrency(
    tenantId: string,
    branchId?: string | null,
  ): Promise<PricingCurrency> {
    const tenant = await this.getTenant(tenantId);
    const baseCurrency = normalizeCurrency(tenant.baseCurrency);
    const tenantReference = tenant.referenceCurrency
      ? normalizeCurrency(tenant.referenceCurrency)
      : baseCurrency;
    const inherited: PricingCurrency = {
      baseCurrency,
      currency: tenantReference,
      source: tenantReference === baseCurrency ? 'base' : 'tenant',
    };
    if (!branchId) return inherited;

    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, tenantId },
      select: { referenceCurrency: true },
    });
    if (!branch) throw new NotFoundException('Branch not found');
    const branchReference = branch.referenceCurrency
      ? normalizeCurrency(branch.referenceCurrency)
      : null;
    if (branchReference && branchReference !== tenantReference) {
      return { baseCurrency, currency: branchReference, source: 'branch' };
    }
    return inherited;
  }

  async updatePricingCurrency(tenantId: string, input: UpdatePricingCurrencyInput) {
    if (input.branchId) {
      return this.setBranchReferenceCurrency(tenantId, input.branchId, input.currency ?? null);
    }
    return this.setTenantReferenceCurrency(tenantId, input.currency ?? null);
  }

  async setTenantReferenceCurrency(tenantId: string, currencyInput: string | null) {
    const tenant = await this.getTenant(tenantId);
    const baseCurrency = normalizeCurrency(tenant.baseCurrency);
    const currency = currencyInput ? this.assertKnownCurrency(currencyInput) : null;
    const target = currency && currency !== baseCurrency ? currency : null;
    if (target && target !== normalizeCurrency(tenant.referenceCurrency, '')) {
      await this.assertCurrencyEnabled(tenantId, target);
    }
    const current = tenant.referenceCurrency ? normalizeCurrency(tenant.referenceCurrency) : null;
    if (target !== current) {
      await this.prisma.tenant.update({
        where: { id: tenantId },
        data: { referenceCurrency: target },
      });
    }
    return {
      baseCurrency,
      currency: target ?? baseCurrency,
      source: target ? ('tenant' as const) : ('base' as const),
    };
  }

  async setBranchReferenceCurrency(
    tenantId: string,
    branchId: string,
    currencyInput: string | null,
  ) {
    const inherited = await this.resolveReferenceCurrency(tenantId);
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, tenantId },
      select: { referenceCurrency: true },
    });
    if (!branch) throw new NotFoundException('Branch not found');
    const currency = currencyInput ? this.assertKnownCurrency(currencyInput) : null;
    const target = currency && currency !== inherited.currency ? currency : null;
    if (target) await this.assertCurrencyEnabled(tenantId, target, branchId);
    const current = branch.referenceCurrency ? normalizeCurrency(branch.referenceCurrency) : null;
    if (target !== current) {
      await this.prisma.branch.update({
        where: { id: branchId },
        data: { referenceCurrency: target },
      });
    }
    return {
      baseCurrency: inherited.baseCurrency,
      currency: target ?? inherited.currency,
      source: target ? ('branch' as const) : inherited.source,
    };
  }

  async setTenantCurrency(
    tenantId: string,
    currencyInput: string,
    input: { isEnabled: boolean; displayOrder?: number },
  ) {
    const currency = this.assertKnownCurrency(currencyInput);
    const tenant = await this.getTenant(tenantId);
    const isBase = currency === normalizeCurrency(tenant.baseCurrency);
    if (isBase && !input.isEnabled) {
      throw new BadRequestException('The base currency must always remain enabled');
    }
    const existing = await this.prisma.tenantCurrency.findUnique({
      where: { tenantId_currency: { tenantId, currency } },
    });
    const row = await this.prisma.tenantCurrency.upsert({
      where: { tenantId_currency: { tenantId, currency } },
      create: {
        tenantId,
        currency,
        isBase,
        isEnabled: input.isEnabled,
        displayOrder: input.displayOrder ?? (isBase ? 0 : 10),
      },
      update: {
        isBase,
        isEnabled: input.isEnabled,
        ...(input.displayOrder === undefined ? {} : { displayOrder: input.displayOrder }),
      },
    });
    if (!input.isEnabled) {
      await this.prisma.branchCurrency.updateMany({
        where: { tenantId, currency },
        data: { isEnabled: false },
      });
    }
    if (input.isEnabled) await this.seedDenominations(tenantId, currency);
    return { ...row, previouslyExists: Boolean(existing) };
  }

  async setBaseCurrency(tenantId: string, currencyInput: string) {
    const currency = this.assertKnownCurrency(currencyInput);
    const tenant = await this.getTenant(tenantId);
    const currentBase = normalizeCurrency(tenant.baseCurrency);
    if (currency === currentBase) {
      return this.prisma.tenantCurrency.upsert({
        where: { tenantId_currency: { tenantId, currency } },
        create: { tenantId, currency, isBase: true, isEnabled: true, displayOrder: 0 },
        update: { isBase: true, isEnabled: true, displayOrder: 0 },
      });
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.tenantCurrency.updateMany({
        where: { tenantId, isBase: true },
        data: { isBase: false, displayOrder: 10 },
      });
      await tx.tenantCurrency.upsert({
        where: { tenantId_currency: { tenantId, currency } },
        create: { tenantId, currency, isBase: true, isEnabled: true, displayOrder: 0 },
        update: { isBase: true, isEnabled: true, displayOrder: 0 },
      });
      await tx.tenant.update({ where: { id: tenantId }, data: { baseCurrency: currency } });
      return tx.tenantCurrency.findUniqueOrThrow({
        where: { tenantId_currency: { tenantId, currency } },
      });
    });
  }

  async setBranchCurrency(
    tenantId: string,
    branchId: string,
    currencyInput: string,
    isEnabled: boolean,
  ) {
    const currency = this.assertKnownCurrency(currencyInput);
    const tenant = await this.getTenant(tenantId);
    if (currency === normalizeCurrency(tenant.baseCurrency)) {
      throw new BadRequestException('The base currency cannot be disabled');
    }
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, tenantId } });
    if (!branch) throw new NotFoundException('Branch not found');
    const tenantCurrency = await this.prisma.tenantCurrency.findUnique({
      where: { tenantId_currency: { tenantId, currency } },
    });
    if (isEnabled && !tenantCurrency?.isEnabled) {
      await this.prisma.tenantCurrency.upsert({
        where: { tenantId_currency: { tenantId, currency } },
        create: { tenantId, currency, isBase: false, isEnabled: false, displayOrder: 10 },
        update: {},
      });
      await this.seedDenominations(tenantId, currency);
    }
    await this.prisma.branchCurrency.upsert({
      where: { branchId_currency: { branchId, currency } },
      create: { tenantId, branchId, currency, isEnabled },
      update: { isEnabled },
    });
    return { tenantId, branchId, currency, isEnabled };
  }

  async assertCurrencyEnabled(tenantId: string, currencyInput: string, branchId?: string | null) {
    const currency = normalizeCurrency(currencyInput);
    const effective = await this.listEffectiveCurrencies(tenantId, branchId);
    if (!effective.some((row) => row.currency === currency && row.isEnabled)) {
      throw new BadRequestException(`Currency ${currency} is not enabled for this branch`);
    }
    return currency;
  }

  async resolveFallbackCurrency(
    tenantId: string,
    preferredInput: string | null | undefined,
    branchId?: string | null,
  ) {
    const effective = (await this.listEffectiveCurrencies(tenantId, branchId)).filter(
      (row) => row.isEnabled,
    );
    const preferred = preferredInput ? normalizeCurrency(preferredInput) : null;
    if (preferred && effective.some((row) => row.currency === preferred)) return preferred;
    return effective.find((row) => row.isBase)?.currency ?? 'VES';
  }

  async seedDenominations(tenantId: string, currencyInput: string) {
    const currency = normalizeCurrency(currencyInput);
    const seeds = DENOMINATION_SEEDS[currency];
    if (!seeds) return 0;
    let seeded = 0;
    for (const denomValue of seeds) {
      await this.prisma.cashDenomination.upsert({
        where: {
          tenantId_currency_denomValue: { tenantId, currency, denomValue },
        },
        create: { tenantId, currency, denomValue, isActive: true },
        update: { isActive: true },
      });
      seeded += 1;
    }
    return seeded;
  }

  private assertKnownCurrency(currencyInput: string) {
    const currency = normalizeCurrency(currencyInput);
    if (!isKnownCurrency(currency)) {
      throw new BadRequestException(`Unsupported currency ${currency}`);
    }
    return currency;
  }

  private async getTenant(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { baseCurrency: true, referenceCurrency: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');
    return tenant;
  }
}
