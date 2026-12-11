import { BadRequestException } from '@nestjs/common';

import { normalizeCurrency } from '@/common/utils/currency';

import {
  getCountryLocalizationPreset,
  getCountryLocalizationFeatures,
} from '../domain/country-localization.preset';
import { TenantRepository, CreateTenantData } from '../domain/tenant.repository.interface';

export class CreateTenantUseCase {
  constructor(private readonly tenantRepository: TenantRepository) {}

  async execute(dto: CreateTenantData) {
    const countryWasProvided = dto.country != null;
    const country = dto.country?.trim().toUpperCase() ?? 'VE';
    if (!country) {
      throw new BadRequestException('Country must be a two-letter ISO code');
    }

    const preset = getCountryLocalizationPreset(country);
    if (!preset) {
      throw new BadRequestException(`Unsupported country ${country}`);
    }

    const baseCurrency = dto.baseCurrency
      ? normalizeCurrency(dto.baseCurrency)
      : preset.baseCurrency;
    if (countryWasProvided && baseCurrency !== preset.baseCurrency) {
      throw new BadRequestException(
        `Country ${country} requires base currency ${preset.baseCurrency}`,
      );
    }

    const result = await this.tenantRepository.create({
      ...dto,
      country: preset.country,
      baseCurrency: countryWasProvided ? preset.baseCurrency : baseCurrency,
    });
    return {
      ...result,
      tenant: {
        ...result.tenant,
        localization: { features: getCountryLocalizationFeatures(preset.country) },
      },
    };
  }
}
