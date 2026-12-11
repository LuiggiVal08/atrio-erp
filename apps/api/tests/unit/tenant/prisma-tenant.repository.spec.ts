import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { PrismaTenantRepository } from '../../../src/modules/tenant/infrastructure/prisma-tenant.repository';

describe('PrismaTenantRepository', () => {
  it('upserts the country tax presets in the tenant creation transaction', async () => {
    const taxFindFirst = jest.fn().mockResolvedValue(null);
    const taxCreate = jest.fn().mockResolvedValue({});
    const tx = {
      tenant: { create: jest.fn().mockResolvedValue({ id: 'tenant-1' }) },
      localizationTax: { findFirst: taxFindFirst, create: taxCreate },
      user: {
        create: jest
          .fn()
          .mockResolvedValue({ id: 'user-1', email: 'admin@example.test', tenantId: 'tenant-1' }),
      },
      role: { create: jest.fn().mockResolvedValue({ id: 'role-1' }) },
      permission: { findMany: jest.fn().mockResolvedValue([]) },
      userRole: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    } as unknown as PrismaService;
    const repository = new PrismaTenantRepository(prisma);

    await repository.create({
      slug: 'acme-co',
      legalName: 'Acme Colombia',
      taxId: '900123456',
      country: 'CO',
      baseCurrency: 'COP',
      adminEmail: 'admin@example.test',
      adminName: 'Admin',
    });

    expect(taxFindFirst).toHaveBeenCalledTimes(3);
    expect(taxCreate).toHaveBeenCalledTimes(3);
    expect(taxFindFirst.mock.calls.map(([call]) => call.where.code)).toEqual([
      'CO_IVA_19',
      'CO_IVA_5',
      'CO_EXENTO_0',
    ]);
    expect(taxCreate.mock.calls.map(([call]) => call.data.rate)).toEqual([19, 5, 0]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('does not duplicate tax codes already provisioned for the tenant', async () => {
    const taxFindFirst = jest.fn().mockResolvedValue({ id: 'existing-tax' });
    const taxCreate = jest.fn();
    const tx = {
      tenant: { create: jest.fn().mockResolvedValue({ id: 'tenant-1' }) },
      localizationTax: { findFirst: taxFindFirst, create: taxCreate },
      user: {
        create: jest
          .fn()
          .mockResolvedValue({ id: 'user-1', email: 'admin@example.test', tenantId: 'tenant-1' }),
      },
      role: { create: jest.fn().mockResolvedValue({ id: 'role-1' }) },
      permission: { findMany: jest.fn().mockResolvedValue([]) },
      userRole: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
    } as unknown as PrismaService;
    const repository = new PrismaTenantRepository(prisma);

    await repository.create({
      slug: 'acme-ve',
      legalName: 'Acme Venezuela',
      taxId: 'J-12345678-0',
      country: 'VE',
      adminEmail: 'admin@example.test',
      adminName: 'Admin',
    });

    expect(taxFindFirst).toHaveBeenCalledTimes(3);
    expect(taxCreate).not.toHaveBeenCalled();
  });
});
