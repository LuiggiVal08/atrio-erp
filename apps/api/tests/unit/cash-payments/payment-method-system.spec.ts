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
    );

    return { controller, repo };
  };

  it('rejects creating another cash drawer payment method', async () => {
    const { controller, repo } = buildController();

    await expect(controller.createPaymentMethod({
      name: 'Efectivo USD',
      type: 'cash',
      destinationType: 'CASH_DRAWER',
      commissionRate: 0,
    }, user)).rejects.toBeInstanceOf(ForbiddenException);
    expect(repo.createPaymentMethod).not.toHaveBeenCalled();
  });

  it('rejects updating the system cash method', async () => {
    const { controller, repo } = buildController();

    await expect(controller.updatePaymentMethod('cash-system', {
      commissionRate: 0.03,
    }, user)).rejects.toBeInstanceOf(ForbiddenException);
    expect(repo.updatePaymentMethod).not.toHaveBeenCalled();
  });

  it('rejects deleting the system cash method', async () => {
    const { controller, repo } = buildController();

    await expect(controller.deletePaymentMethod('cash-system', user)).rejects.toBeInstanceOf(ForbiddenException);
    expect(repo.deletePaymentMethod).not.toHaveBeenCalled();
  });
});
