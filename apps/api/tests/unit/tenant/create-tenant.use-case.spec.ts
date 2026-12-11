import { BadRequestException } from '@nestjs/common';

import { CreateTenantUseCase } from '../../../src/modules/tenant/application/create-tenant.use-case';
import {
  CreateTenantData,
  TenantRepository,
} from '../../../src/modules/tenant/domain/tenant.repository.interface';

describe('CreateTenantUseCase', () => {
  const tenantRepository: TenantRepository = {
    create: jest.fn(),
    findById: jest.fn(),
    findAll: jest.fn(),
    update: jest.fn(),
  };
  const useCase = new CreateTenantUseCase(tenantRepository);
  const tenantData: CreateTenantData = {
    slug: 'acme',
    legalName: 'Acme Corp',
    taxId: 'J-12345678-0',
    adminEmail: 'admin@acme.test',
    adminName: 'Admin',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (tenantRepository.create as jest.Mock).mockResolvedValue({
      tenant: { id: 'tenant-1' },
      adminUser: { id: 'user-1', email: tenantData.adminEmail, tenantId: 'tenant-1' },
    });
  });

  it.each([
    ['VE', 'VES'],
    ['CO', 'COP'],
  ])('uses the %s country preset base currency', async (country, baseCurrency) => {
    const result = await useCase.execute({ ...tenantData, country });

    expect(tenantRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ country, baseCurrency }),
    );
    expect(result.tenant.localization?.features).toMatchObject({
      requiresIGTF: country === 'VE',
      supportsAutomaticWithholdings: country === 'CO',
    });
  });

  it('keeps the existing default behavior when country is omitted', async () => {
    const result = await useCase.execute({ ...tenantData, baseCurrency: 'VED' });

    expect(tenantRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ country: 'VE', baseCurrency: 'VES' }),
    );
    expect(result.tenant.localization?.features?.requiresSpecialTaxpayerForWithholdings).toBe(true);
  });

  it('rejects unsupported countries', async () => {
    await expect(useCase.execute({ ...tenantData, country: 'MX' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects a provided country that is empty', async () => {
    await expect(useCase.execute({ ...tenantData, country: '  ' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects a base currency that conflicts with the selected country', async () => {
    await expect(
      useCase.execute({ ...tenantData, country: 'CO', baseCurrency: 'VES' }),
    ).rejects.toThrow(BadRequestException);
  });
});
