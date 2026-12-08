import { getCountryLocalizationFeatures } from '../domain/country-localization.preset';
import { TenantRepository } from '../domain/tenant.repository.interface';

export class GetTenantUseCase {
  constructor(private readonly tenantRepository: TenantRepository) {}

  async findById(id: string) {
    const tenant = await this.tenantRepository.findById(id);
    return tenant
      ? {
          ...tenant,
          localization: { features: getCountryLocalizationFeatures(tenant.country) },
        }
      : null;
  }

  async findAll() {
    const tenants = await this.tenantRepository.findAll();
    return tenants.map((tenant) => ({
      ...tenant,
      localization: { features: getCountryLocalizationFeatures(tenant.country) },
    }));
  }
}
