import { BadRequestException, Injectable, Inject, NotFoundException } from '@nestjs/common';
import {
  CreateTaxData,
  LocalizationRepository,
  UpdateTaxData,
} from '../domain/localization.repository.interface';

type TaxDateInput = Date | string | null | undefined;

type CreateTaxInput = Omit<CreateTaxData, 'validFrom' | 'validTo'> & {
  validFrom?: TaxDateInput;
  validTo?: TaxDateInput;
};

type UpdateTaxInput = Omit<UpdateTaxData, 'validFrom' | 'validTo'> & {
  validFrom?: TaxDateInput;
  validTo?: TaxDateInput;
};

@Injectable()
export class LocalizationTaxService {
  constructor(@Inject('LocalizationRepository') private readonly repo: LocalizationRepository) {}

  async create(data: CreateTaxInput) {
    const validFrom = this.parseDate(data.validFrom);
    const validTo = this.parseDate(data.validTo);
    const parsed: CreateTaxData = {
      ...data,
      validFrom: validFrom ?? undefined,
      validTo: validTo ?? null,
      code: data.code ?? data.name,
    };
    return this.repo.createTax(parsed);
  }

  async findAll(tenantId: string) {
    return this.repo.findAllTaxes(tenantId);
  }

  async findById(id: string) {
    const tax = await this.repo.findTaxById(id);
    if (!tax) throw new NotFoundException('Tax not found');
    return tax;
  }

  async update(id: string, data: UpdateTaxInput) {
    const existing = await this.repo.findTaxById(id);
    if (!existing) throw new NotFoundException('Tax not found');

    const parsed = this.parseUpdate(data);
    const validFrom = parsed.validFrom ?? existing.validFrom;
    const validTo = parsed.validTo === undefined ? existing.validTo : parsed.validTo;
    if (validTo && validTo <= validFrom) {
      throw new BadRequestException('validTo must be later than validFrom');
    }

    const startsNewVersion = parsed.rate !== undefined
      || parsed.liability !== undefined
      || parsed.calculationBase !== undefined
      || parsed.validFrom !== undefined
      || parsed.validTo !== undefined
      || parsed.name !== undefined
      || parsed.code !== undefined
      || parsed.taxRegimeId !== undefined
      || parsed.exemptReason !== undefined;

    if (startsNewVersion) {
      return this.repo.createTaxVersion(id, parsed);
    }
    return this.repo.updateTax(id, parsed);
  }

  async delete(id: string) {
    const existing = await this.repo.findTaxById(id);
    if (!existing) throw new NotFoundException('Tax not found');
    return this.repo.deleteTax(id);
  }

  private parseDate(value: TaxDateInput): Date | null {
    if (value === null || value === undefined) return null;
    return value instanceof Date ? value : new Date(value);
  }

  private parseUpdate(data: UpdateTaxInput): UpdateTaxData {
    const validFrom = this.parseDate(data.validFrom);
    const validTo = this.parseDate(data.validTo);
    const parsed = { ...data } as unknown as UpdateTaxData;
    delete parsed.validFrom;
    delete parsed.validTo;
    if (validFrom) parsed.validFrom = validFrom;
    if (validTo) parsed.validTo = validTo;
    return parsed;
  }
}
