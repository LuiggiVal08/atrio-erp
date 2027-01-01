import { PartnerController } from '../../../src/core/business-partners/infrastructure/partner.controller';

describe('PartnerController credit balance in credit limit currency', () => {
  const tenantId = 't1';
  const user = { id: 'user-1', effectiveTenantId: tenantId };

  const buildPartner = (overrides: Record<string, any> = {}) => ({
    id: 'p1',
    tenantId,
    deletedAt: null,
    defaultCurrency: 'VES',
    creditLimit: 1000,
    creditLimitCurrency: null,
    creditBlocked: false,
    creditBlockReason: null,
    creditBlockedAt: null,
    ...overrides,
  });

  // Emulates Prisma: only receivables matching `where.currency` are returned.
  const buildPrisma = () => {
    const allReceivables = [
      { balance: '500', currency: 'VES' },
      { balance: '100', currency: 'USD' },
    ];
    return {
      partnerMigrationMap: {
        findMany: jest.fn().mockResolvedValue([{ legacyId: 'c1' }, { legacyId: 'c2' }]),
      },
      receivable: {
        findMany: jest.fn(async ({ where }: any) =>
          allReceivables.filter((r) => !where?.currency || r.currency === where.currency),
        ),
      },
    };
  };

  const buildController = (partner: any) => {
    const prisma = buildPrisma();
    const partnerService: any = {
      findPartnerById: jest.fn().mockResolvedValue(partner),
    };
    const partnerRepository: any = {
      findById: jest.fn().mockResolvedValue(partner),
    };
    const controller = new PartnerController(partnerService, partnerRepository, prisma as any);
    return { controller, prisma };
  };

  it('sums only receivables in the credit limit currency (USD) and reports matching currencies', async () => {
    const partner = buildPartner({ creditLimitCurrency: 'USD' });
    const { controller, prisma } = buildController(partner);

    const result = await controller.getCommercialHistory('p1', tenantId, user);

    expect(prisma.receivable.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId,
          customerId: { in: ['c1', 'c2'] },
          status: { in: ['OPEN', 'PARTIAL'] },
          currency: 'USD',
        }),
      }),
    );
    expect(result.credit.limit).toEqual({ amount: 1000, currency: 'USD' });
    expect(result.credit.currentBalance).toEqual({
      amount: 100,
      currency: 'USD',
    });
    expect(result.credit.available).toEqual({ amount: 900, currency: 'USD' });
  });

  it('falls back to partner default currency when creditLimitCurrency is not set', async () => {
    const partner = buildPartner();
    const { controller, prisma } = buildController(partner);

    const result = await controller.getCommercialHistory('p1', tenantId, user);

    expect(prisma.receivable.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ currency: 'VES' }),
      }),
    );
    expect(result.credit.limit).toEqual({ amount: 1000, currency: 'VES' });
    expect(result.credit.currentBalance).toEqual({
      amount: 500,
      currency: 'VES',
    });
    expect(result.credit.available).toEqual({ amount: 500, currency: 'VES' });
  });
});
