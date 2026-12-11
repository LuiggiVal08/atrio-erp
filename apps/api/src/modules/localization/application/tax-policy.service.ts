import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import { LocalizationRepository } from '../domain/localization.repository.interface';

export interface ResolvedTax {
  id: string;
  name: string;
  code: string | null;
  localCode: string | null;
  rate: number;
  taxRate: number;
  liability: 'GRAVADO' | 'EXENTO' | 'NO_SUJETO';
  isExempt: boolean;
  calculationBase: 'LINE_NET' | 'SUBTOTAL' | 'CURRENCY_PAYMENT';
  type: string;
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
    code?: string | null;
    localCode?: string | null;
    type?: string;
  }): ResolvedTax {
    if (tax.type === 'TRANSACTION_TAX') {
      throw new BadRequestException(
        'El impuesto de transacción no puede asignarse como IVA de producto',
      );
    }
    const bucket =
      tax.liability === 'EXENTO'
        ? 'exempt'
        : tax.liability === 'NO_SUJETO'
          ? 'nonTaxable'
          : 'taxable';
    const percent = Number(tax.rate ?? 0);
    return {
      id: tax.id,
      name: tax.name,
      code: tax.code ?? null,
      localCode: tax.localCode ?? null,
      rate: percent,
      taxRate: bucket === 'taxable' ? percent : 0,
      liability: tax.liability,
      isExempt: tax.isExempt,
      calculationBase: tax.calculationBase,
      type: tax.type ?? 'VAT',
      bucket,
    };
  }
}
