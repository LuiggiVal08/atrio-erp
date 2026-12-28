import { AIAssistantFlagService } from '../../../src/core/ai-providers/application/ai-assistant-flag.service';
import { PrismaService } from '../../../src/infrastructure/database/prisma.service';

describe('AIAssistantFlagService', () => {
  let service: AIAssistantFlagService;
  let prismaMock: { tenant: { findUnique: jest.Mock } };

  beforeEach(() => {
    prismaMock = {
      tenant: {
        findUnique: jest.fn(),
      },
    };
    service = new AIAssistantFlagService(prismaMock as unknown as PrismaService);
  });

  it('returns false when global kill-switch AI_ASSISTANTS_ENABLED is false', async () => {
    const env = { AI_ASSISTANTS_ENABLED: 'false' };
    const result = await service.isEnabled('tenant-1', 'reports', env);
    expect(result).toBe(false);
    expect(prismaMock.tenant.findUnique).not.toHaveBeenCalled();
  });

  it('returns true when environment variable override AI_ASSISTANT_REPORTS_ENABLED is true', async () => {
    const env = { AI_ASSISTANTS_ENABLED: 'true', AI_ASSISTANT_REPORTS_ENABLED: 'true' };
    const result = await service.isEnabled('tenant-1', 'reports', env);
    expect(result).toBe(true);
    expect(prismaMock.tenant.findUnique).not.toHaveBeenCalled();
  });

  it('global kill-switch overrides environment variable override', async () => {
    const env = { AI_ASSISTANTS_ENABLED: 'false', AI_ASSISTANT_REPORTS_ENABLED: 'true' };
    const result = await service.isEnabled('tenant-1', 'reports', env);
    expect(result).toBe(false);
    expect(prismaMock.tenant.findUnique).not.toHaveBeenCalled();
  });

  it('returns true when tenant settings explicitly set assistants.reports to true', async () => {
    prismaMock.tenant.findUnique.mockResolvedValue({
      settings: {
        aiProvider: {
          assistants: {
            reports: true,
          },
        },
      },
    });

    const result = await service.isEnabled('tenant-1', 'reports', {
      AI_ASSISTANTS_ENABLED: 'true',
    });
    expect(result).toBe(true);
    expect(prismaMock.tenant.findUnique).toHaveBeenCalledWith({
      where: { id: 'tenant-1' },
      select: { settings: true },
    });
  });

  it('returns false by default when neither env override nor tenant settings enable the assistant', async () => {
    prismaMock.tenant.findUnique.mockResolvedValue({
      settings: {
        aiProvider: {
          assistants: {
            reports: false,
          },
        },
      },
    });

    const result = await service.isEnabled('tenant-1', 'reports', {});
    expect(result).toBe(false);
    expect(prismaMock.tenant.findUnique).toHaveBeenCalledWith({
      where: { id: 'tenant-1' },
      select: { settings: true },
    });
  });
});
