import { TenantModuleService } from '@/modules/tenant/application/tenant-module.service';

describe('TenantModuleService', () => {
  const prisma = {
    tenant: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };

  const service = new TenantModuleService(prisma as never);

  it('accepts the audit module when updating enabled modules', async () => {
    prisma.tenant.update.mockResolvedValue({
      enabledModules: ['reports', 'audit'],
    });

    await expect(
      service.setEnabledModules('tenant-1', ['reports', 'audit']),
    ).resolves.toEqual({ enabledModules: ['reports', 'audit'] });
  });
});
