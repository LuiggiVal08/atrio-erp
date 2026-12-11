import { BadRequestException } from '@nestjs/common';

import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { PaymentRateService } from '../../../src/modules/cash-payments/application/payment-rate.service';
import { CurrencyRateService } from '../../../src/modules/localization/application/currency-rate.service';

describe('PaymentRateService', () => {
  let service: PaymentRateService;
  let rates: { getRateAtDate: jest.Mock };
  let currencies: { assertCurrencyEnabled: jest.Mock };
  let prisma: any;

  beforeEach(() => {
    rates = { getRateAtDate: jest.fn() };
    currencies = { assertCurrencyEnabled: jest.fn().mockResolvedValue(undefined) };
    prisma = {
      tenant: {
        findUnique: jest.fn().mockResolvedValue({
          baseCurrency: 'VES',
          country: 'VE',
          isSpecialTaxpayer: true,
        }),
      },
      currencyRate: { findFirst: jest.fn() },
      localizationTax: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'igtf',
          code: 'VE_IGTF_3',
          localCode: 'IGTF',
          rate: 3,
          type: 'TRANSACTION_TAX',
        }),
      },
    };
    service = new PaymentRateService(
      rates as unknown as CurrencyRateService,
      prisma as PrismaService,
      currencies as any,
    );
  });

  it('uses rate 1 without a lookup when the line is already in the base currency', async () => {
    const result = await service.resolve({
      tenantId: 't1',
      amount: 20,
      currency: 'VES',
      documentCurrency: 'VES',
    });

    expect(result).toEqual(
      expect.objectContaining({
        exchangeRate: 1,
        baseAmount: 20,
        appliedDocumentAmount: 20,
        igtfAmount: 0,
        igtfBaseAmount: 0,
      }),
    );
    expect(rates.getRateAtDate).not.toHaveBeenCalled();
  });

  it('takes the registered rate from currency_rates and freezes it on the line', async () => {
    rates.getRateAtDate.mockResolvedValue({ id: 'rate-1', rate: 54.5 });

    const result = await service.resolve({
      tenantId: 't1',
      amount: 10,
      currency: 'USD',
      documentCurrency: 'VES',
      applyTransactionTax: true,
    });

    expect(rates.getRateAtDate).toHaveBeenCalledWith('t1', 'USD', 'VES', expect.any(Date));
    expect(result).toEqual(
      expect.objectContaining({
        exchangeRate: 54.5,
        currencyRateId: 'rate-1',
        baseAmount: 545,
        appliedDocumentAmount: 545,
        igtfRate: 0.03,
        igtfAmount: 0.3,
        igtfBaseAmount: 16.35,
        igtfDocumentAmount: 16.35,
      }),
    );
  });

  it('freezes the explicitly selected currency rate', async () => {
    prisma.currencyRate.findFirst.mockResolvedValue({ id: 'rate-chosen', rate: 50 });

    const result = await service.resolve({
      tenantId: 't1',
      amount: 10,
      currency: 'USD',
      documentCurrency: 'VES',
      currencyRateId: 'rate-chosen',
      applyTransactionTax: true,
    });

    expect(result).toEqual(
      expect.objectContaining({
        exchangeRate: 50,
        currencyRateId: 'rate-chosen',
        baseAmount: 500,
        appliedDocumentAmount: 500,
        igtfBaseAmount: 15,
        igtfDocumentAmount: 15,
      }),
    );
    expect(rates.getRateAtDate).not.toHaveBeenCalled();
  });

  it('converts a VES line into the USD document currency using the registered inverse rate', async () => {
    rates.getRateAtDate.mockResolvedValue({ id: 'rate-2', rate: 1 / 54.5 });

    const result = await service.resolve({
      tenantId: 't1',
      amount: 545,
      currency: 'VES',
      documentCurrency: 'USD',
    });

    expect(result.appliedDocumentAmount).toBeCloseTo(10, 2);
    expect(result.baseAmount).toBe(545);
  });

  it('rejects a client rate that differs from the registered rate when there is no reason', async () => {
    rates.getRateAtDate.mockResolvedValue({ id: 'rate-1', rate: 54.5 });

    await expect(
      service.resolve({
        tenantId: 't1',
        amount: 10,
        currency: 'USD',
        documentCurrency: 'VES',
        exchangeRate: 60,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('does not charge IGTF when the tenant country has no such tax', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'COP', country: 'CO' });
    prisma.localizationTax.findFirst.mockResolvedValue(null);
    rates.getRateAtDate.mockResolvedValue({ id: 'rate-usd', rate: 4000 });

    const result = await service.resolve({
      tenantId: 't1',
      amount: 100,
      currency: 'USD',
      documentCurrency: 'USD',
      applyTransactionTax: true,
    });

    expect(result.igtfRate).toBe(0);
    expect(result.igtfAmount).toBe(0);
    expect(prisma.localizationTax.findFirst).not.toHaveBeenCalled();
  });

  it('rounds amounts using the currency decimal precision', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ baseCurrency: 'COP', country: 'CO' });
    prisma.localizationTax.findFirst.mockResolvedValue(null);

    const result = await service.resolve({
      tenantId: 't1',
      amount: 100.6,
      currency: 'COP',
      documentCurrency: 'COP',
    });

    expect(result.baseAmount).toBe(100.6);
    expect(result.appliedDocumentAmount).toBe(100.6);
  });

  it('rejects a payment currency that the branch does not accept', async () => {
    currencies.assertCurrencyEnabled.mockRejectedValueOnce(
      new BadRequestException('Moneda no habilitada'),
    );

    await expect(
      service.resolve({
        tenantId: 't1',
        amount: 10,
        currency: 'USD',
        documentCurrency: 'VES',
        branchId: 'branch-1',
      }),
    ).rejects.toThrow(BadRequestException);

    expect(currencies.assertCurrencyEnabled).toHaveBeenCalledWith('t1', 'USD', 'branch-1');
  });

  it('uses the configured IGTF rate instead of a hardcoded 3 percent', async () => {
    prisma.localizationTax.findFirst.mockResolvedValue({ rate: 5 });
    rates.getRateAtDate.mockResolvedValue({ id: 'rate-1', rate: 54.5 });

    const result = await service.resolve({
      tenantId: 't1',
      amount: 10,
      currency: 'USD',
      documentCurrency: 'VES',
      applyTransactionTax: true,
    });

    expect(result.igtfRate).toBe(0.05);
    expect(result.igtfAmount).toBe(0.5);
  });

  it('accepts a justified rate override', async () => {
    rates.getRateAtDate.mockResolvedValue({ id: 'rate-1', rate: 54.5 });

    const result = await service.resolve({
      tenantId: 't1',
      amount: 10,
      currency: 'USD',
      documentCurrency: 'VES',
      exchangeRate: 60,
      rateReason: 'Tasa acordada con el cliente',
    });

    expect(result.exchangeRate).toBe(60);
    expect(result.baseAmount).toBe(600);
    expect(result.rateReason).toBe('Tasa acordada con el cliente');
  });
});
