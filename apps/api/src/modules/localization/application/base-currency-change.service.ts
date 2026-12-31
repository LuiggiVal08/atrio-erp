import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { isKnownCurrency, normalizeCurrency, roundCurrencyAmount } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

const MAX_RATE_AGE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const DENOMINATION_AUDIT_EVENT = 'MASTER_DENOMINATION_NORMALIZATION';
const REFERENCE_PRICE_RESTORE_EVENT = 'REFERENCE_PRICE_RESTORE';

export interface BaseCurrencyRateUsage {
  id: string;
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  date: Date;
  source: string;
  direction: 'direct' | 'inverse';
  appliedRate: number;
}

export interface BaseCurrencyChangePreview {
  tenantId: string;
  fromCurrency: string;
  toCurrency: string;
  pivotCurrency: string | null;
  rate: number;
  rateUsages: BaseCurrencyRateUsage[];
  maxRateAgeDays: number;
  affectedCounts: {
    products: number;
    productCostHistory: number;
    productSupplier: number;
  };
}

export interface ChangeBaseCurrencyInput {
  expectedBase: string;
  target: string;
  confirm: boolean;
  pivotCurrency?: string;
}

export interface NormalizeMasterDenominationInput {
  sourceCurrency: string;
  expectedBase: string;
  confirm: boolean;
}

export interface RestoreReferenceDenominationInput {
  referenceCurrency: string;
  confirm: boolean;
}

type RateClient = Pick<PrismaService, 'currencyRate'>;
type CountClient = Pick<PrismaService, 'product' | 'productCostHistory' | 'productSupplier'>;
type WriteClient = Pick<
  PrismaService,
  | 'tenant'
  | 'tenantCurrency'
  | 'product'
  | 'productCostHistory'
  | 'productSupplier'
  | 'currencyBaseChange'
>;

@Injectable()
export class BaseCurrencyChangeService {
  constructor(private readonly prisma: PrismaService) {}

  async preview(
    tenantId: string,
    targetInput: string,
    pivotInput?: string,
    now: Date = new Date(),
  ): Promise<BaseCurrencyChangePreview> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { baseCurrency: true, referenceCurrency: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const fromCurrency = normalizeCurrency(tenant.baseCurrency);
    const toCurrency = normalizeCurrency(targetInput);
    if (!isKnownCurrency(toCurrency) || toCurrency === fromCurrency) {
      throw new BadRequestException('Invalid target currency');
    }

    const enabled = await this.prisma.tenantCurrency.findFirst({
      where: {
        tenantId,
        currency: toCurrency,
        OR: [{ isBase: true }, { isEnabled: true }],
      },
    });
    if (!enabled) throw new BadRequestException('Target currency is not enabled');

    const automaticPivot = tenant.referenceCurrency
      ? normalizeCurrency(tenant.referenceCurrency)
      : null;
    const pivotInputCode = pivotInput ? normalizeCurrency(pivotInput) : null;
    if (pivotInputCode && !isKnownCurrency(pivotInputCode)) {
      throw new BadRequestException('Invalid pivot currency');
    }
    const usablePivot =
      pivotInputCode && pivotInputCode !== fromCurrency && pivotInputCode !== toCurrency
        ? pivotInputCode
        : null;
    const pivotCurrency =
      usablePivot ??
      (automaticPivot && automaticPivot !== fromCurrency && automaticPivot !== toCurrency
        ? automaticPivot
        : null);

    const resolution = await this.resolveRate(
      this.prisma,
      tenantId,
      fromCurrency,
      toCurrency,
      pivotCurrency,
      now,
    );
    const affectedCounts = await this.countAffected(this.prisma, tenantId);

    return {
      tenantId,
      fromCurrency,
      toCurrency,
      pivotCurrency: resolution.pivotCurrency,
      rate: resolution.rate,
      rateUsages: resolution.usages,
      maxRateAgeDays: MAX_RATE_AGE_DAYS,
      affectedCounts,
    };
  }

  async change(
    tenantId: string,
    input: ChangeBaseCurrencyInput,
    actorId?: string | null,
    now: Date = new Date(),
  ): Promise<BaseCurrencyChangePreview> {
    if (!input.confirm) throw new BadRequestException('Confirmation required');
    if (normalizeCurrency(input.expectedBase) === normalizeCurrency(input.target)) {
      throw new BadRequestException('expectedBase must differ from target');
    }

    const preview = await this.preview(tenantId, input.target, input.pivotCurrency, now);
    if (normalizeCurrency(input.expectedBase) !== preview.fromCurrency) {
      throw new ConflictException(`Base currency is already ${preview.toCurrency}`);
    }

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.tenant.findUnique({
        where: { id: tenantId },
        select: { baseCurrency: true },
      });
      if (!current) throw new NotFoundException('Tenant not found');
      if (normalizeCurrency(current.baseCurrency) !== preview.fromCurrency) {
        throw new ConflictException(`Base currency is already ${preview.toCurrency}`);
      }

      const affectedCounts = await this.convertMasters(
        tx,
        tenantId,
        preview.fromCurrency,
        preview.toCurrency,
        preview.rate,
      );

      await tx.tenantCurrency.updateMany({
        where: { tenantId, isBase: true },
        data: { isBase: false, displayOrder: 10 },
      });
      await tx.tenantCurrency.upsert({
        where: { tenantId_currency: { tenantId, currency: preview.toCurrency } },
        create: {
          tenantId,
          currency: preview.toCurrency,
          isBase: true,
          isEnabled: true,
          displayOrder: 0,
        },
        update: { isBase: true, isEnabled: true, displayOrder: 0 },
      });
      await tx.tenant.update({
        where: { id: tenantId },
        data: { baseCurrency: preview.toCurrency },
      });
      await tx.currencyBaseChange.create({
        data: {
          tenantId,
          fromCurrency: preview.fromCurrency,
          toCurrency: preview.toCurrency,
          pivotCurrency: preview.pivotCurrency,
          rate: preview.rate,
          rateUsages: preview.rateUsages as any,
          affectedCounts: affectedCounts as any,
          createdBy: actorId ?? null,
        },
      });

      return { ...preview, affectedCounts };
    });
  }

  async previewDenomination(
    tenantId: string,
    sourceCurrencyInput: string,
    expectedBase: string,
    now: Date = new Date(),
  ): Promise<BaseCurrencyChangePreview> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { baseCurrency: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const baseCurrency = normalizeCurrency(tenant.baseCurrency);
    if (normalizeCurrency(expectedBase) !== baseCurrency) {
      throw new ConflictException(`Base currency is already ${baseCurrency}`);
    }

    const sourceCurrency = normalizeCurrency(sourceCurrencyInput);
    if (!isKnownCurrency(sourceCurrency) || sourceCurrency === baseCurrency) {
      throw new BadRequestException('Invalid source currency');
    }

    await this.assertNotNormalized(this.prisma, tenantId, sourceCurrency, baseCurrency);

    const resolution = await this.resolveRate(
      this.prisma,
      tenantId,
      sourceCurrency,
      baseCurrency,
      null,
      now,
    );
    const affectedCounts = await this.countAffected(this.prisma, tenantId);

    return {
      tenantId,
      fromCurrency: sourceCurrency,
      toCurrency: baseCurrency,
      pivotCurrency: null,
      rate: resolution.rate,
      rateUsages: resolution.usages,
      maxRateAgeDays: MAX_RATE_AGE_DAYS,
      affectedCounts,
    };
  }

  async previewReferenceRestore(
    tenantId: string,
    referenceCurrencyInput: string,
    now: Date = new Date(),
  ): Promise<BaseCurrencyChangePreview> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { baseCurrency: true, referenceCurrency: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const baseCurrency = normalizeCurrency(tenant.baseCurrency);
    const referenceCurrency = tenant.referenceCurrency
      ? normalizeCurrency(tenant.referenceCurrency)
      : null;
    if (!referenceCurrency || referenceCurrency === baseCurrency) {
      throw new BadRequestException('Tenant has no separate reference currency');
    }
    if (normalizeCurrency(referenceCurrencyInput, '') !== referenceCurrency) {
      throw new BadRequestException('Invalid reference currency');
    }

    await this.assertNotRestored(this.prisma, tenantId, baseCurrency, referenceCurrency);

    const resolution = await this.resolveRate(
      this.prisma,
      tenantId,
      baseCurrency,
      referenceCurrency,
      null,
      now,
    );
    const affectedCounts = await this.countAffected(this.prisma, tenantId);

    return {
      tenantId,
      fromCurrency: baseCurrency,
      toCurrency: referenceCurrency,
      pivotCurrency: null,
      rate: resolution.rate,
      rateUsages: resolution.usages,
      maxRateAgeDays: MAX_RATE_AGE_DAYS,
      affectedCounts,
    };
  }

  async restoreReferenceDenomination(
    tenantId: string,
    input: RestoreReferenceDenominationInput,
    actorId?: string | null,
    now: Date = new Date(),
  ): Promise<BaseCurrencyChangePreview> {
    if (!input.confirm) throw new BadRequestException('Confirmation required');

    const preview = await this.previewReferenceRestore(tenantId, input.referenceCurrency, now);

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.tenant.findUnique({
        where: { id: tenantId },
        select: { baseCurrency: true, referenceCurrency: true },
      });
      if (
        !current ||
        normalizeCurrency(current.baseCurrency) !== preview.fromCurrency ||
        normalizeCurrency(current.referenceCurrency, '') !== preview.toCurrency
      ) {
        throw new ConflictException('Tenant currency configuration changed');
      }

      await this.assertNotRestored(tx, tenantId, preview.fromCurrency, preview.toCurrency);

      const affectedCounts = await this.convertMasters(
        tx,
        tenantId,
        preview.fromCurrency,
        preview.toCurrency,
        preview.rate,
      );

      await tx.currencyBaseChange.create({
        data: {
          tenantId,
          fromCurrency: preview.fromCurrency,
          toCurrency: preview.toCurrency,
          pivotCurrency: null,
          rate: preview.rate,
          rateUsages: {
            eventType: REFERENCE_PRICE_RESTORE_EVENT,
            usages: preview.rateUsages,
          } as any,
          affectedCounts: affectedCounts as any,
          createdBy: actorId ?? null,
        },
      });

      return { ...preview, affectedCounts };
    });
  }

  async normalizeDenomination(
    tenantId: string,
    input: NormalizeMasterDenominationInput,
    actorId?: string | null,
    now: Date = new Date(),
  ): Promise<BaseCurrencyChangePreview> {
    if (!input.confirm) throw new BadRequestException('Confirmation required');

    const preview = await this.previewDenomination(
      tenantId,
      input.sourceCurrency,
      input.expectedBase,
      now,
    );

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.tenant.findUnique({
        where: { id: tenantId },
        select: { baseCurrency: true },
      });
      if (!current || normalizeCurrency(current.baseCurrency) !== preview.toCurrency) {
        throw new ConflictException(`Base currency is already ${preview.toCurrency}`);
      }
      await this.assertNotNormalized(tx, tenantId, preview.fromCurrency, preview.toCurrency);

      const affectedCounts = await this.convertMasters(
        tx,
        tenantId,
        preview.fromCurrency,
        preview.toCurrency,
        preview.rate,
      );

      await tx.currencyBaseChange.create({
        data: {
          tenantId,
          fromCurrency: preview.fromCurrency,
          toCurrency: preview.toCurrency,
          pivotCurrency: null,
          rate: preview.rate,
          rateUsages: {
            eventType: DENOMINATION_AUDIT_EVENT,
            usages: preview.rateUsages,
          } as any,
          affectedCounts: affectedCounts as any,
          createdBy: actorId ?? null,
        },
      });

      return { ...preview, affectedCounts };
    });
  }

  private async assertNotNormalized(
    client: Pick<PrismaService, 'currencyBaseChange'>,
    tenantId: string,
    sourceCurrency: string,
    baseCurrency: string,
  ): Promise<void> {
    const existing = await client.currencyBaseChange.findFirst({
      where: {
        tenantId,
        fromCurrency: sourceCurrency,
        toCurrency: baseCurrency,
        rateUsages: { path: ['eventType'], equals: DENOMINATION_AUDIT_EVENT },
      },
    });
    if (existing) {
      throw new ConflictException(
        `${sourceCurrency} masters are already normalized to ${baseCurrency}`,
      );
    }
  }

  private async assertNotRestored(
    client: Pick<PrismaService, 'currencyBaseChange'>,
    tenantId: string,
    fromCurrency: string,
    toCurrency: string,
  ): Promise<void> {
    const existing = await client.currencyBaseChange.findFirst({
      where: {
        tenantId,
        fromCurrency,
        toCurrency,
        rateUsages: { path: ['eventType'], equals: REFERENCE_PRICE_RESTORE_EVENT },
      },
    });
    if (existing) {
      throw new ConflictException(
        `${toCurrency} reference prices are already restored from ${fromCurrency}`,
      );
    }
  }

  private async resolveRate(
    client: RateClient,
    tenantId: string,
    fromCurrency: string,
    toCurrency: string,
    pivotCurrency: string | null,
    now: Date,
  ): Promise<{ rate: number; usages: BaseCurrencyRateUsage[]; pivotCurrency: string | null }> {
    const direct = await this.findPairRate(client, tenantId, fromCurrency, toCurrency, now);
    if (direct) {
      return { rate: direct.appliedRate, usages: [direct], pivotCurrency: null };
    }

    if (!pivotCurrency) {
      throw new BadRequestException(
        `No hay una tasa vigente para convertir ${fromCurrency} a ${toCurrency}. Regístrala en Tasas de cambio.`,
      );
    }

    const fromToPivot = await this.findPairRate(client, tenantId, fromCurrency, pivotCurrency, now);
    const targetToPivot = await this.findPairRate(client, tenantId, toCurrency, pivotCurrency, now);
    if (!fromToPivot || !targetToPivot) {
      throw new BadRequestException(
        `No hay una tasa vigente para convertir ${fromCurrency} a ${toCurrency} usando ${pivotCurrency}. Regístrala en Tasas de cambio.`,
      );
    }

    return {
      rate: fromToPivot.appliedRate / targetToPivot.appliedRate,
      usages: [fromToPivot, targetToPivot],
      pivotCurrency,
    };
  }

  private async findPairRate(
    client: RateClient,
    tenantId: string,
    fromCurrency: string,
    toCurrency: string,
    now: Date,
  ): Promise<BaseCurrencyRateUsage | null> {
    const direct = await this.findFreshRate(client, tenantId, fromCurrency, toCurrency, now);
    if (direct) {
      return { ...direct, direction: 'direct', appliedRate: direct.rate };
    }

    const inverse = await this.findFreshRate(client, tenantId, toCurrency, fromCurrency, now);
    if (inverse) {
      return { ...inverse, direction: 'inverse', appliedRate: 1 / inverse.rate };
    }

    return null;
  }

  private async findFreshRate(
    client: RateClient,
    tenantId: string,
    fromCurrency: string,
    toCurrency: string,
    now: Date,
  ): Promise<Omit<BaseCurrencyRateUsage, 'direction' | 'appliedRate'> | null> {
    const row = await client.currencyRate.findFirst({
      where: {
        tenantId,
        fromCurrency,
        toCurrency,
        date: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
      orderBy: { date: 'desc' },
    });
    if (!row || !(Number(row.rate) > 0)) return null;

    const ageDays = (now.getTime() - row.date.getTime()) / DAY_MS;
    if (ageDays > MAX_RATE_AGE_DAYS || ageDays < -1) return null;

    return {
      id: row.id,
      fromCurrency: normalizeCurrency(row.fromCurrency),
      toCurrency: normalizeCurrency(row.toCurrency),
      rate: Number(row.rate),
      date: row.date,
      source: row.source,
    };
  }

  private async countAffected(
    client: CountClient,
    tenantId: string,
  ): Promise<BaseCurrencyChangePreview['affectedCounts']> {
    const [products, histories, suppliers] = await Promise.all([
      client.product.count({ where: { tenantId } }),
      client.productCostHistory.count({ where: { tenantId } }),
      client.productSupplier.count({ where: { product: { tenantId } } }),
    ]);
    return {
      products,
      productCostHistory: histories,
      productSupplier: suppliers,
    };
  }

  private async convertMasters(
    client: WriteClient,
    tenantId: string,
    fromCurrency: string,
    toCurrency: string,
    rate: number,
  ): Promise<BaseCurrencyChangePreview['affectedCounts']> {
    const [products, histories, suppliers] = await Promise.all([
      client.product.findMany({
        where: { tenantId },
        select: { id: true, unitPrice: true, costPrice: true },
      }),
      client.productCostHistory.findMany({
        where: { tenantId },
        select: { id: true, unitCost: true },
      }),
      client.productSupplier.findMany({
        where: { product: { tenantId } },
        select: { id: true, unitCost: true, lastCost: true },
      }),
    ]);

    for (const product of products) {
      await client.product.update({
        where: { id: product.id },
        data: {
          unitPrice: this.convertAmount(product.unitPrice, rate, toCurrency),
          costPrice: this.convertAmount(product.costPrice, rate, toCurrency),
        },
      });
    }
    for (const history of histories) {
      await client.productCostHistory.update({
        where: { id: history.id },
        data: { unitCost: this.convertAmount(history.unitCost, rate, toCurrency) },
      });
    }
    for (const supplier of suppliers) {
      await client.productSupplier.update({
        where: { id: supplier.id },
        data: {
          unitCost: this.convertAmount(supplier.unitCost, rate, toCurrency),
          lastCost: this.convertAmount(supplier.lastCost, rate, toCurrency),
        },
      });
    }

    return {
      products: products.length,
      productCostHistory: histories.length,
      productSupplier: suppliers.length,
    };
  }

  private convertAmount(value: unknown, rate: number, currency: string): number {
    const amount = typeof value === 'number' ? value : Number(value);
    return roundCurrencyAmount((Number.isFinite(amount) ? amount : 0) * rate, currency);
  }
}
