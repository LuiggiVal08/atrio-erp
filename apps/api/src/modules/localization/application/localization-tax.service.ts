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
      code: data.code?.trim() || null,
      localCode: data.localCode?.trim() || null,
    };
    return this.repo.createTax(parsed);
  }

  async findAll(tenantId: string) {
    return this.repo.findAllTaxes(tenantId);
  }

  async findById(id: string, tenantId?: string) {
    const tax = await this.repo.findTaxById(id);
    if (!tax || (tenantId && tax.tenantId !== tenantId)) {
      throw new NotFoundException('Tax not found');
    }
    return tax;
  }

  async update(id: string, data: UpdateTaxInput, tenantId?: string) {
    const existing = await this.repo.findTaxById(id);
    if (!existing || (tenantId && existing.tenantId !== tenantId)) {
      throw new NotFoundException('Tax not found');
    }
    if (existing.validTo) {
      throw new BadRequestException('Cannot update a superseded tax version');
    }

    const parsed = this.parseUpdate(data);
    const validFrom = parsed.validFrom ?? existing.validFrom;
    const validTo = parsed.validTo === undefined ? existing.validTo : parsed.validTo;
    if (validTo && validTo <= validFrom) {
      throw new BadRequestException('validTo must be later than validFrom');
    }

    const startsNewVersion =
      (parsed.rate !== undefined && parsed.rate !== existing.rate) ||
      (parsed.liability !== undefined && parsed.liability !== existing.liability) ||
      (parsed.calculationBase !== undefined &&
        parsed.calculationBase !== existing.calculationBase) ||
      (parsed.validFrom !== undefined &&
        parsed.validFrom.getTime() !== existing.validFrom.getTime()) ||
      (parsed.validTo !== undefined && parsed.validTo !== null) ||
      (parsed.name !== undefined && parsed.name !== existing.name) ||
      (parsed.code !== undefined && parsed.code !== existing.code) ||
      (parsed.localCode !== undefined && parsed.localCode !== existing.localCode) ||
      (parsed.taxRegimeId !== undefined && parsed.taxRegimeId !== existing.taxRegimeId) ||
      (parsed.exemptReason !== undefined && parsed.exemptReason !== existing.exemptReason);

    if (startsNewVersion) {
      return this.repo.createTaxVersion(id, parsed);
    }
    return this.repo.updateTax(id, parsed);
  }

  async delete(id: string, tenantId?: string) {
    const existing = await this.repo.findTaxById(id);
    if (!existing || (tenantId && existing.tenantId !== tenantId)) {
      throw new NotFoundException('Tax not found');
    }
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
    if (data.validTo !== undefined) parsed.validTo = validTo;
    if (data.name !== undefined) {
      const trimmed = data.name.trim();
      if (!trimmed) throw new BadRequestException('Tax name is required');
      parsed.name = trimmed;
    }
    if (data.country !== undefined) {
      parsed.country = data.country.trim().toUpperCase();
    }
    if (data.code !== undefined) {
      parsed.code = data.code?.trim() || null;
    }
    if (data.localCode !== undefined) {
      parsed.localCode = data.localCode?.trim() || null;
    }
    if (data.exemptReason !== undefined) {
      parsed.exemptReason = data.exemptReason?.trim() || null;
    }
    return parsed;
  }
}
