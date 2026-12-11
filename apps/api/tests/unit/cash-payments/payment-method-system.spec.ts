import { ForbiddenException } from '@nestjs/common';

import { CashPaymentsController } from '@/modules/cash-payments/infrastructure/cash-payments.controller';

describe('CashPaymentsController system payment method', () => {
  const user = { effectiveTenantId: 'tenant-1' };
  const systemCash = {
    id: 'cash-system',
    tenantId: 'tenant-1',
    name: 'Efectivo',
    type: 'CASH',
    currency: 'VES',
    commissionRate: 0,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    destinationType: 'CASH_DRAWER',
    defaultAccountId: null,
    defaultWalletId: null,
    isSystem: true,
  };

  const buildController = () => {
    const repo = {
      findAllPaymentMethods: jest.fn().mockResolvedValue([systemCash]),
      createPaymentMethod: jest.fn().mockResolvedValue(systemCash),
      updatePaymentMethod: jest.fn().mockResolvedValue(systemCash),
      deletePaymentMethod: jest.fn().mockResolvedValue(systemCash),
      findBankAccountById: jest.fn(),
    };
    const bankAccountService = { findById: jest.fn() };
    const walletService = { findById: jest.fn() };
    const prisma = { localizationTax: { findFirst: jest.fn() } };
    const controller = new CashPaymentsController(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      bankAccountService as any,
      walletService as any,
      repo as any,
      {} as any,
      prisma as any,
    );

    return { controller, repo };
  };

  it('rejects creating another cash drawer payment method', async () => {
    const { controller, repo } = buildController();

    await expect(
      controller.createPaymentMethod(
        {
          name: 'Efectivo USD',
          type: 'cash',
          destinationType: 'CASH_DRAWER',
          commissionRate: 0,
        },
        user,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repo.createPaymentMethod).not.toHaveBeenCalled();
  });

  it('allows updating only IGTF/commission on the system cash method', async () => {
    const { controller, repo } = buildController();
    const prisma = (controller as any).prisma;
    prisma.localizationTax.findFirst.mockResolvedValue({ id: 'tax-igtf' });

    await expect(
      controller.updatePaymentMethod(
        'cash-system',
        {
          name: 'Renamed',
          type: 'OTHER',
          destinationType: 'BANK_ACCOUNT',
          isActive: false,
          commissionRate: 0.01,
          applyTransactionTax: true,
          transactionTaxId: 'tax-igtf',
        } as any,
        user,
      ),
    ).resolves.toBeDefined();

    expect(repo.updatePaymentMethod).toHaveBeenCalledWith('cash-system', 'tenant-1', {
      name: 'Efectivo',
      type: 'CASH',
      destinationType: 'CASH_DRAWER',
      commissionRate: 0.01,
      isActive: true,
      defaultAccountId: null,
      defaultWalletId: null,
      applyTransactionTax: true,
      transactionTaxId: 'tax-igtf',
    });
  });

  it('rejects deleting the system cash method', async () => {
    const { controller, repo } = buildController();

    await expect(controller.deletePaymentMethod('cash-system', user)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(repo.deletePaymentMethod).not.toHaveBeenCalled();
  });
});
