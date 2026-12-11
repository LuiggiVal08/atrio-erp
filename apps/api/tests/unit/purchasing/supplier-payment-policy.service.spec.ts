import { SupplierPaymentPolicyService } from '../../../src/modules/purchasing/application/supplier-payment-policy.service';

describe('SupplierPaymentPolicyService', () => {
  let service: SupplierPaymentPolicyService;
  let prisma: any;
  let currencies: any;

  beforeEach(() => {
    prisma = {
      partner: { findFirst: jest.fn().mockResolvedValue({ id: 'partner-1' }) },
      partnerPaymentCurrency: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn(),
        deleteMany: jest.fn(),
      },
      tenant: { findUnique: jest.fn().mockResolvedValue({ baseCurrency: 'VES' }) },
    };
    currencies = {
      assertCurrencyEnabled: jest
        .fn()
        .mockImplementation((_tenantId, currency) => Promise.resolve(currency)),
    };
    service = new SupplierPaymentPolicyService(prisma, currencies);
  });

  it('rejects an incompatible settlement mode and rate basis', async () => {
    await expect(
      service.upsert('tenant-1', 'partner-1', {
        currency: 'USD',
        settlementMode: 'SAME_AS_INVOICE',
        rateBasis: 'OFFICIAL_AT_PAYMENT',
      }),
    ).rejects.toThrow('SAME_AS_INVOICE requires INVOICE_RATE');
    expect(prisma.partnerPaymentCurrency.upsert).not.toHaveBeenCalled();
  });

  it('resolves the default policy for a foreign currency', async () => {
    await expect(service.resolve('tenant-1', 'partner-1', 'USD')).resolves.toEqual({
      currency: 'USD',
      settlementCurrency: 'USD',
      settlementMode: 'SAME_AS_INVOICE',
      rateBasis: 'INVOICE_RATE',
      appliesIgtf: true,
      requiresRateReason: false,
      isDefault: true,
    });
  });

  it('resolves an explicitly accepted alternate payment currency', async () => {
    prisma.partnerPaymentCurrency.findMany.mockResolvedValue([
      {
        currency: 'USD',
        settlementCurrency: 'EUR',
        settlementMode: 'ALTERNATE_CURRENCY',
        rateBasis: 'OFFICIAL_AT_PAYMENT',
        isEnabled: true,
        appliesIgtf: true,
        requiresRateReason: false,
        validFrom: null,
        validTo: null,
      },
    ]);

    await expect(service.resolve('tenant-1', 'partner-1', 'USD', 'EUR')).resolves.toEqual({
      currency: 'USD',
      settlementCurrency: 'EUR',
      settlementMode: 'ALTERNATE_CURRENCY',
      rateBasis: 'OFFICIAL_AT_PAYMENT',
      appliesIgtf: true,
      requiresRateReason: false,
      isDefault: false,
    });
  });

  it('does not accept an alternate payment currency that is not configured', async () => {
    await expect(service.resolve('tenant-1', 'partner-1', 'USD', 'EUR')).resolves.toMatchObject({
      currency: 'USD',
      settlementCurrency: 'USD',
      settlementMode: 'SAME_AS_INVOICE',
      isDefault: true,
    });
  });
});
