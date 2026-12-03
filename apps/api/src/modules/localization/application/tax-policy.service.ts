import { Inject, Injectable } from '@nestjs/common';
import { LocalizationRepository } from '../domain/localization.repository.interface';

export interface ResolvedTax {
  id: string;
  name: string;
  rate: number;
  taxRate: number;
  liability: 'GRAVADO' | 'EXENTO' | 'NO_SUJETO';
  isExempt: boolean;
  calculationBase: 'LINE_NET' | 'SUBTOTAL' | 'CURRENCY_PAYMENT';
  bucket: 'taxable' | 'exempt' | 'nonTaxable';
}

@Injectable()
export class TaxPolicyService {
  constructor(@Inject('LocalizationRepository') private readonly repo: LocalizationRepository) {}

  async resolve(input: {
    tenantId: string;
    productTaxId?: string | null;
    categoryTaxId?: string | null;
    taxRegimeId?: string | null;
    date?: Date;
  }): Promise<ResolvedTax | null> {
    const date = input.date ?? new Date();
    const candidates = [input.productTaxId, input.categoryTaxId];

    for (const id of candidates) {
      if (!id) continue;
      const tax = await this.repo.findEffectiveTax(id, date);
      if (tax?.isActive) return this.toResolvedTax(tax);
    }

    if (input.taxRegimeId) {
      const regime = await this.repo.findTaxRegimeById(input.tenantId, input.taxRegimeId);
      if (regime?.defaultTaxId) {
        const tax = await this.repo.findEffectiveTax(regime.defaultTaxId, date);
        if (tax?.isActive) return this.toResolvedTax(tax);
      }
    }

    return null;
  }

  private toResolvedTax(tax: {
    id: string;
    name: string;
    rate: number;
    liability: 'GRAVADO' | 'EXENTO' | 'NO_SUJETO';
    isExempt: boolean;
    calculationBase: 'LINE_NET' | 'SUBTOTAL' | 'CURRENCY_PAYMENT';
  }): ResolvedTax {
    const bucket = tax.liability === 'EXENTO'
      ? 'exempt'
      : tax.liability === 'NO_SUJETO'
        ? 'nonTaxable'
        : 'taxable';
    return {
      id: tax.id,
      name: tax.name,
      rate: tax.rate,
      taxRate: bucket === 'taxable' ? tax.rate : 0,
      liability: tax.liability,
      isExempt: tax.isExempt,
      calculationBase: tax.calculationBase,
      bucket,
    };
  }
}
