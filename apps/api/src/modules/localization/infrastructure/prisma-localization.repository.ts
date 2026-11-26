import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { LocalizationRepository } from '../domain/localization.repository.interface';
import { LocalizationTax } from '../domain/localization-tax.entity';
import { CurrencyRate } from '../domain/currency-rate.entity';

@Injectable()
export class PrismaLocalizationRepository implements LocalizationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createTax(data: { tenantId: string; name: string; rate: number; type: 'percentage' | 'fixed'; country?: string }): Promise<LocalizationTax> {
    const r = await this.prisma.localizationTax.create({ data });
    return new LocalizationTax(r.id, r.tenantId, r.name, r.rate, r.type as any, r.isActive, r.createdAt, r.updatedAt, r.country);
  }

  async findAllTaxes(tenantId: string): Promise<LocalizationTax[]> {
    const records = await this.prisma.localizationTax.findMany({ where: { tenantId } });
    return records.map(r => new LocalizationTax(r.id, r.tenantId, r.name, r.rate, r.type as any, r.isActive, r.createdAt, r.updatedAt, r.country));
  }

  async findTaxById(id: string): Promise<LocalizationTax | null> {
    const r = await this.prisma.localizationTax.findUnique({ where: { id } });
    if (!r) return null;
    return new LocalizationTax(r.id, r.tenantId, r.name, r.rate, r.type as any, r.isActive, r.createdAt, r.updatedAt, r.country);
  }

  async updateTax(id: string, data: any): Promise<LocalizationTax> {
    const r = await this.prisma.localizationTax.update({ where: { id }, data });
    return new LocalizationTax(r.id, r.tenantId, r.name, r.rate, r.type as any, r.isActive, r.createdAt, r.updatedAt, r.country);
  }

  async deleteTax(id: string): Promise<void> {
    await this.prisma.localizationTax.delete({ where: { id } });
  }

  async createCurrencyRate(data: { tenantId: string; fromCurrency: string; toCurrency: string; rate: number; date: Date; source?: string; provider?: string | null }): Promise<CurrencyRate> {
    const r = await this.prisma.currencyRate.create({ data: { ...data, source: data.source ?? 'manual', provider: data.provider ?? null } });
    return new CurrencyRate(r.id, r.tenantId, r.fromCurrency, r.toCurrency, r.rate, r.date, r.createdAt, r.source, r.provider, r.validTo);
  }

  async upsertCurrencyRate(data: { tenantId: string; fromCurrency: string; toCurrency: string; rate: number; date: Date; source?: string; provider?: string | null }): Promise<CurrencyRate> {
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
    return new CurrencyRate(r.id, r.tenantId, r.fromCurrency, r.toCurrency, r.rate, r.date, r.createdAt, r.source, r.provider, r.validTo);
  }

  async findRates(tenantId: string, fromCurrency?: string, toCurrency?: string): Promise<CurrencyRate[]> {
    const records = await this.prisma.currencyRate.findMany({
      where: {
        tenantId,
        ...(fromCurrency ? { fromCurrency } : {}),
        ...(toCurrency ? { toCurrency } : {}),
      },
      orderBy: { date: 'desc' },
    });
    return records.map(r => new CurrencyRate(r.id, r.tenantId, r.fromCurrency, r.toCurrency, r.rate, r.date, r.createdAt, r.source, r.provider, r.validTo));
  }

  async findRateAtDate(tenantId: string, fromCurrency: string, toCurrency: string, date: Date): Promise<CurrencyRate | null> {
    const r = await this.prisma.currencyRate.findFirst({
      where: {
        tenantId, fromCurrency, toCurrency,
        date: { lte: date },
        OR: [{ validTo: null }, { validTo: { gt: date } }],
      },
      orderBy: { date: 'desc' },
    });
    if (!r) return null;
    return new CurrencyRate(r.id, r.tenantId, r.fromCurrency, r.toCurrency, r.rate, r.date, r.createdAt, r.source, r.provider, r.validTo);
  }
}
