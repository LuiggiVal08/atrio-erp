import { Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

import { CurrencyRate } from '../domain/currency-rate.entity';
import { LocalizationTax } from '../domain/localization-tax.entity';
import {
  CreateTaxData,
  LocalizationRepository,
  UpdateTaxData,
} from '../domain/localization.repository.interface';
import { TaxRegime } from '../domain/tax-regime.entity';

@Injectable()
export class PrismaLocalizationRepository implements LocalizationRepository {
  constructor(private readonly prisma: PrismaService) {}

  private toTax(r: any): LocalizationTax {
    return new LocalizationTax(
      r.id,
      r.tenantId,
      r.name,
      Number(r.rate),
      r.type,
      r.isActive,
      r.createdAt,
      r.updatedAt,
      r.country,
      r.liability ?? 'GRAVADO',
      r.calculationBase ?? 'LINE_NET',
      r.validFrom ?? r.createdAt,
      r.validTo ?? null,
      r.code ?? null,
      r.taxRegimeId ?? null,
      r.exemptReason ?? null,
      r.supersededById ?? null,
      r.localCode ?? null,
    );
  }

  async createTax(data: CreateTaxData): Promise<LocalizationTax> {
    const r = await this.prisma.localizationTax.create({
      data: {
        tenantId: data.tenantId,
        name: data.name,
        rate: data.rate,
        type: data.type,
        country: data.country ?? 'VE',
        code: data.code ?? null,
        localCode: data.localCode ?? null,
        liability: data.liability ?? 'GRAVADO',
        calculationBase: data.calculationBase ?? 'LINE_NET',
        validFrom: data.validFrom ?? new Date(),
        validTo: data.validTo ?? null,
        taxRegimeId: data.taxRegimeId ?? null,
        exemptReason: data.exemptReason ?? null,
      } as any,
    });
    return this.toTax(r);
  }

  async createTaxVersion(id: string, data: UpdateTaxData): Promise<LocalizationTax> {
    const current = await this.prisma.localizationTax.findUnique({ where: { id } });
    if (!current) throw new Error('Tax not found');

    return this.prisma.$transaction(async (tx: any) => {
      const validFrom = data.validFrom ?? new Date();
      const replacement = await tx.localizationTax.create({
        data: {
          tenantId: current.tenantId,
          name: data.name ?? current.name,
          rate: data.rate ?? Number(current.rate),
          type: data.type ?? current.type,
          country: data.country ?? current.country,
          code: data.code === undefined ? current.code : data.code,
          localCode: data.localCode === undefined ? (current as any).localCode : data.localCode,
          liability: data.liability ?? current.liability,
          calculationBase: data.calculationBase ?? current.calculationBase,
          validFrom,
          validTo: data.validTo ?? null,
          taxRegimeId: data.taxRegimeId === undefined ? current.taxRegimeId : data.taxRegimeId,
          exemptReason: data.exemptReason === undefined ? current.exemptReason : data.exemptReason,
          isActive: data.isActive ?? current.isActive,
          supersededById: null,
        } as any,
      });
      await tx.localizationTax.update({
        where: { id },
        data: { validTo: validFrom, supersededById: replacement.id },
      });
      if (!replacement.validTo) {
        await tx.product.updateMany({
          where: { tenantId: current.tenantId, taxId: id },
          data: { taxId: replacement.id },
        });
        await tx.productCategory.updateMany({
          where: { tenantId: current.tenantId, defaultTaxId: id },
          data: { defaultTaxId: replacement.id },
        });
        await tx.taxRegime.updateMany({
          where: { tenantId: current.tenantId, defaultTaxId: id },
          data: { defaultTaxId: replacement.id },
        });
        await tx.paymentMethod.updateMany({
          where: { tenantId: current.tenantId, transactionTaxId: id },
          data: { transactionTaxId: replacement.id },
        });
      }
      return this.toTax(replacement);
    });
  }

  async findAllTaxes(tenantId: string): Promise<LocalizationTax[]> {
    const records = await this.prisma.localizationTax.findMany({
      where: { tenantId, validTo: null },
      orderBy: { validFrom: 'desc' },
    });
    return records.map((r) => this.toTax(r));
  }

  async findTaxById(id: string): Promise<LocalizationTax | null> {
    const r = await this.prisma.localizationTax.findUnique({ where: { id } });
    return r ? this.toTax(r) : null;
  }

  async findEffectiveTax(id: string, date: Date): Promise<LocalizationTax | null> {
    let currentId: string | null = id;
    const visited = new Set<string>();
    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const record: any = await this.prisma.localizationTax.findUnique({
        where: { id: currentId },
      });
      if (!record) return null;
      if (record.validFrom <= date && (!record.validTo || record.validTo > date)) {
        return this.toTax(record);
      }
      currentId = record.supersededById ?? null;
    }
    return null;
  }

  async findTaxRegimeById(tenantId: string, id: string): Promise<TaxRegime | null> {
    const r = await this.prisma.taxRegime.findFirst({
      where: { id, tenantId },
    });
    if (!r) return null;
    return new TaxRegime(
      r.id,
      r.tenantId,
      r.code,
      r.countryCode,
      r.name,
      r.defaultTaxId ?? null,
      r.isActive,
      r.createdAt,
    );
  }

  async updateTax(id: string, data: UpdateTaxData): Promise<LocalizationTax> {
    const r = await this.prisma.localizationTax.update({ where: { id }, data: data as any });
    return this.toTax(r);
  }

  async deleteTax(id: string): Promise<void> {
    await this.prisma.localizationTax.delete({ where: { id } });
  }

  async createCurrencyRate(data: {
    tenantId: string;
    fromCurrency: string;
    toCurrency: string;
    rate: number;
    date: Date;
    source?: string;
    provider?: string | null;
  }): Promise<CurrencyRate> {
    const r = await this.prisma.currencyRate.create({
      data: { ...data, source: data.source ?? 'manual', provider: data.provider ?? null },
    });
    return new CurrencyRate(
      r.id,
      r.tenantId,
      r.fromCurrency,
      r.toCurrency,
      Number(r.rate),
      r.date,
      r.createdAt,
      r.source,
      r.provider,
      r.validTo,
    );
  }

  async upsertCurrencyRate(data: {
    tenantId: string;
    fromCurrency: string;
    toCurrency: string;
    rate: number;
    date: Date;
    source?: string;
    provider?: string | null;
  }): Promise<CurrencyRate> {
    const r = await this.prisma.currencyRate.upsert({
      where: {
        tenantId_fromCurrency_toCurrency_date: {
          tenantId: data.tenantId,
          fromCurrency: data.fromCurrency,
          toCurrency: data.toCurrency,
          date: data.date,
        },
      },
      create: { ...data, source: data.source ?? 'manual', provider: data.provider ?? null },
      update: { rate: data.rate, source: data.source ?? 'manual', provider: data.provider ?? null },
    });
    return new CurrencyRate(
      r.id,
      r.tenantId,
      r.fromCurrency,
      r.toCurrency,
      Number(r.rate),
      r.date,
      r.createdAt,
      r.source,
      r.provider,
      r.validTo,
    );
  }

  async findRates(
    tenantId: string,
    fromCurrency?: string,
    toCurrency?: string,
  ): Promise<CurrencyRate[]> {
    const records = await this.prisma.currencyRate.findMany({
      where: {
        tenantId,
        ...(fromCurrency ? { fromCurrency } : {}),
        ...(toCurrency ? { toCurrency } : {}),
      },
      orderBy: { date: 'desc' },
    });
    return records.map(
      (r) =>
        new CurrencyRate(
          r.id,
          r.tenantId,
          r.fromCurrency,
          r.toCurrency,
          Number(r.rate),
          r.date,
          r.createdAt,
          r.source,
          r.provider,
          r.validTo,
        ),
    );
  }

  async findRateAtDate(
    tenantId: string,
    fromCurrency: string,
    toCurrency: string,
    date: Date,
  ): Promise<CurrencyRate | null> {
    const r = await this.prisma.currencyRate.findFirst({
      where: {
        tenantId,
        fromCurrency,
        toCurrency,
        date: { lte: date },
        OR: [{ validTo: null }, { validTo: { gt: date } }],
      },
      orderBy: { date: 'desc' },
    });
    if (!r) return null;
    return new CurrencyRate(
      r.id,
      r.tenantId,
      r.fromCurrency,
      r.toCurrency,
      Number(r.rate),
      r.date,
      r.createdAt,
      r.source,
      r.provider,
      r.validTo,
    );
  }
}
