import { PurchasingFiscalService } from '../../../src/modules/purchasing/application/purchasing-fiscal.service';

describe('PurchasingFiscalService', () => {
  const line = { quantity: 2, unitCost: 50, taxRate: 16 };

  function service(country: string, settings: any = {}, igftRate: number | null = null) {
    const prisma = {
      tenant: { findUnique: jest.fn().mockResolvedValue({ country, settings }) },
      localizationTax: {
        findFirst: jest.fn().mockResolvedValue(igftRate === null ? null : { rate: igftRate }),
      },
    };
    return new PurchasingFiscalService(prisma as any);
  }

  it('calculates VAT on the discounted base with two-decimal money', async () => {
    const result = await service('VE').calculate({
      tenantId: 't1',
      currency: 'VES',
      lines: [{ ...line, discountRate: 10 }],
    });

    expect(result.country).toBe('VE');
    expect(result.subtotal).toBe(100);
    expect(result.discountAmount).toBe(10);
    expect(result.taxAmount).toBe(14.4);
    expect(result.total).toBe(104.4);
    expect(result.lines[0].taxes[0].taxType).toBe('IVA_DEBIT');
    expect(result.lines[0].taxes[0].isWithholding).toBe(false);
    expect(Number(result.lines[0].taxes[0].amount)).toBe(14.4);
  });

  it('applies a global discount proportionally to taxes and totals', async () => {
    const result = await service('VE').calculate({
      tenantId: 't1',
      currency: 'VES',
      lines: [{ ...line, discountRate: 10 }],
      globalDiscountRate: 10,
    });

    expect(result.globalDiscountAmount).toBe(9);
    expect(result.discountAmount).toBe(19);
    expect(result.taxAmount).toBe(12.96);
    expect(result.total).toBe(93.96);
  });

  it('applies Colombian VAT and withholdings', async () => {
    const result = await service('CO').calculate({
      tenantId: 't1',
      currency: 'COP',
      lines: [{ quantity: 1, unitCost: 100 }],
      withholdingsEnabled: true,
    });

    expect(result.country).toBe('CO');
    expect(result.taxAmount).toBe(19);
    expect(result.withholdingAmount).toBe(6.01);
    expect(result.total).toBe(112.99);
    expect(result.lines[0].taxes.map((tax) => tax.taxType)).toEqual([
      'IVA_DEBIT',
      'RETE_IVA',
      'RETE_FUENTE',
      'RETE_ICA',
    ]);
  });

  it('adds IGTF and special-contributor VAT retention in Venezuela', async () => {
    const result = await service('VE', { purchasing: { withholdingRates: { IGTF: 3 } } }).calculate(
      {
        tenantId: 't1',
        currency: 'USD',
        lines: [{ quantity: 1, unitCost: 100 }],
        supplierContributorType: 'special',
      },
    );

    expect(result.taxAmount).toBe(16);
    expect(result.withholdingAmount).toBe(15);
    expect(result.total).toBe(101);
    expect(result.lines[0].taxes.map((tax) => tax.taxType)).toEqual([
      'IVA_DEBIT',
      'IGTF',
      'RETE_IVA',
    ]);
  });

  it('derives Venezuelan withholdings from the partner tax regime', async () => {
    const result = await service('VE', { purchasing: { withholdingRates: { IGTF: 3 } } }).calculate(
      {
        tenantId: 't1',
        currency: 'USD',
        lines: [{ quantity: 1, unitCost: 100 }],
        supplierTaxRegime: 'PUBLIC',
      },
    );

    expect(result.withholdingAmount).toBe(19);
    expect(result.total).toBe(97);
    expect(result.lines[0].taxes.map((tax) => tax.taxType)).toEqual([
      'IVA_DEBIT',
      'IGTF',
      'RETE_IVA',
    ]);
  });

  it.each([
    ['ES', 'professional', undefined, 21, 15, 106],
    ['MX', undefined, true, 16, 10, 106],
    ['AR', undefined, true, 21, 6, 115],
    ['CL', undefined, true, 19, 10, 109],
  ])(
    'supports %s fiscal profile',
    async (country, contributor, enabled, tax, withholding, total) => {
      const result = await service(country as string).calculate({
        tenantId: 't1',
        currency: country === 'ES' ? 'EUR' : 'USD',
        lines: [{ quantity: 1, unitCost: 100 }],
        supplierContributorType: contributor as string | undefined,
        withholdingsEnabled: enabled as boolean | undefined,
      });

      expect(result.country).toBe(country);
      expect(result.taxAmount).toBe(tax);
      expect(result.withholdingAmount).toBe(withholding);
      expect(result.total).toBe(total);
    },
  );

  it('uses explicit line taxes instead of the country defaults', async () => {
    const result = await service('VE').calculate({
      tenantId: 't1',
      currency: 'VES',
      lines: [
        {
          quantity: 1,
          unitCost: 100,
          taxes: [{ taxType: 'IVA_DEBIT', percentage: 8 }],
        },
      ],
    });

    expect(result.taxAmount).toBe(8);
    expect(result.total).toBe(108);
  });

  it('uses the country IGTF configuration when tenant settings have no override', async () => {
    const result = await service('VE', {}, 5).calculate({
      tenantId: 't1',
      currency: 'USD',
      lines: [{ quantity: 1, unitCost: 100 }],
    });

    expect(result.withholdingAmount).toBe(5);
    expect(result.lines[0].taxes.map((tax) => tax.taxType)).toContain('IGTF');
  });

  it('does not apply IGTF when the country has no configured tax', async () => {
    const result = await service('VE').calculate({
      tenantId: 't1',
      currency: 'USD',
      lines: [{ quantity: 1, unitCost: 100 }],
    });

    expect(result.withholdingAmount).toBe(0);
    expect(result.lines[0].taxes.map((tax) => tax.taxType)).not.toContain('IGTF');
  });

  it('reads VAT and withholding overrides from tenant settings', async () => {
    const result = await service('VE', {
      purchasing: { vatRates: { VE: 10 }, withholdingRates: { IGTF: 5 } },
    }).calculate({
      tenantId: 't1',
      currency: 'USD',
      lines: [{ quantity: 1, unitCost: 100 }],
    });

    expect(result.taxAmount).toBe(10);
    expect(result.withholdingAmount).toBe(5);
    expect(result.total).toBe(105);
  });

  it('rejects percentages above 100', async () => {
    await expect(
      service('VE').calculate({
        tenantId: 't1',
        currency: 'VES',
        lines: [{ quantity: 1, unitCost: 100, taxRate: 101 }],
      }),
    ).rejects.toThrow('tax percentage must be between 0 and 100');
  });
});
