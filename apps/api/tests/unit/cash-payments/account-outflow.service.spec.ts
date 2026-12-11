import { BadRequestException, NotFoundException } from '@nestjs/common';

import { BankAccountService } from '../../../src/modules/cash-payments/application/bank-account.service';
import { WalletService } from '../../../src/modules/cash-payments/application/wallet.service';

describe('digital account outflows', () => {
  describe('BankAccountService.registerOutflow', () => {
    it('atomically debits a bank account and records an outflow in account currency', async () => {
      const tx = {
        bankAccount: {
          findFirst: jest.fn().mockResolvedValue({ id: 'ba-1', currency: 'USD' }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        bankMovement: { create: jest.fn().mockResolvedValue({ id: 'movement-1' }) },
      };
      const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
      const service = new BankAccountService({} as any, prisma as any);

      await service.registerOutflow('t1', 'ba-1', { amount: 12.34, description: ' Retiro ' }, 'u1');

      expect(tx.bankAccount.findFirst).toHaveBeenCalledWith({
        where: { id: 'ba-1', tenantId: 't1', isActive: true },
      });
      expect(tx.bankAccount.updateMany).toHaveBeenCalledWith({
        where: { id: 'ba-1', tenantId: 't1', isActive: true, balance: { gte: 12.34 } },
        data: { balance: { decrement: 12.34 } },
      });
      expect(tx.bankMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: 't1',
          bankAccountId: 'ba-1',
          type: 'out',
          amount: 12.34,
          currency: 'USD',
          exchangeRate: 1,
          accountAmount: 12.34,
          referenceType: 'manual',
          referenceId: null,
          paymentMethod: 'manual',
          idempotencyKey: null,
          description: 'Retiro',
          userId: 'u1',
        }),
      });
    });

    it('rejects insufficient balance without creating a movement', async () => {
      const tx = {
        bankAccount: {
          findFirst: jest.fn().mockResolvedValue({ id: 'ba-1', currency: 'USD' }),
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
        bankMovement: { create: jest.fn() },
      };
      const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
      const service = new BankAccountService({} as any, prisma as any);

      await expect(service.registerOutflow('t1', 'ba-1', { amount: 5 }, 'u1')).rejects.toThrow(
        new BadRequestException('Insufficient bank account balance'),
      );
      expect(tx.bankMovement.create).not.toHaveBeenCalled();
    });
  });

  describe('WalletService.registerOutflow', () => {
    it('atomically debits a wallet and records an outflow in wallet currency', async () => {
      const tx = {
        wallet: {
          findFirst: jest.fn().mockResolvedValue({ id: 'w-1', currency: 'EUR' }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        walletMovement: { create: jest.fn().mockResolvedValue({ id: 'movement-1' }) },
      };
      const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
      const service = new WalletService(prisma as any, {} as any);

      await service.registerOutflow('t1', 'w-1', { amount: 25 }, 'u1');

      expect(tx.wallet.findFirst).toHaveBeenCalledWith({
        where: { id: 'w-1', tenantId: 't1', isActive: true },
      });
      expect(tx.wallet.updateMany).toHaveBeenCalledWith({
        where: { id: 'w-1', tenantId: 't1', isActive: true, balance: { gte: 25 } },
        data: { balance: { decrement: 25 } },
      });
      expect(tx.walletMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: 't1',
          walletId: 'w-1',
          type: 'out',
          amount: 25,
          currency: 'EUR',
          exchangeRate: 1,
          accountAmount: 25,
          referenceType: 'manual',
          paymentMethod: 'manual',
          userId: 'u1',
        }),
      });
    });

    it('rejects inactive or missing wallets', async () => {
      const tx = {
        wallet: { findFirst: jest.fn().mockResolvedValue(null), updateMany: jest.fn() },
        walletMovement: { create: jest.fn() },
      };
      const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
      const service = new WalletService(prisma as any, {} as any);

      await expect(service.registerOutflow('t1', 'missing', { amount: 5 }, 'u1')).rejects.toThrow(
        NotFoundException,
      );
      expect(tx.wallet.updateMany).not.toHaveBeenCalled();
    });
  });

  it('rejects non-positive amounts before opening a transaction', async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new BankAccountService({} as any, prisma as any);
    await expect(service.registerOutflow('t1', 'ba-1', { amount: 0 }, 'u1')).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
