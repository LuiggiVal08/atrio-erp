import { BadRequestException } from '@nestjs/common';

import { PrismaService } from '../../../src/infrastructure/database/prisma.service';
import { PaymentDestinationService } from '../../../src/modules/cash-payments/application/payment-destination.service';

describe('PaymentDestinationService', () => {
  let service: PaymentDestinationService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      paymentMethod: { findFirst: jest.fn().mockResolvedValue(null) },
      bankAccount: { findFirst: jest.fn().mockResolvedValue({ id: 'bdv-ves', currency: 'VES' }) },
      wallet: { findFirst: jest.fn().mockResolvedValue({ id: 'paypal-usd', currency: 'USD' }) },
    };
    service = new PaymentDestinationService(prisma as PrismaService);
  });

  const base = {
    tenantId: 'tenant-1',
    cashRegisterId: 'register-1',
  };

  it('resolves cash to the open drawer for any currency without a bank or wallet', async () => {
    await expect(service.resolve({ ...base, method: 'CASH', currency: 'USD' })).resolves.toEqual({
      type: 'CASH_DRAWER',
      id: 'register-1',
      commissionRate: 0,
    });
    expect(prisma.bankAccount.findFirst).not.toHaveBeenCalled();
    expect(prisma.wallet.findFirst).not.toHaveBeenCalled();
  });

  it('requires an explicit account when the method has no default', async () => {
    await expect(service.resolve({ ...base, method: 'transfer', currency: 'VES' })).rejects.toThrow(
      'Selecciona la cuenta bancaria',
    );
  });

  it('resolves a bank transfer to the selected active account matching the currency', async () => {
    await expect(
      service.resolve({
        ...base,
        method: 'TRANSFER',
        currency: 'VES',
        destinationId: 'bdv-ves',
      }),
    ).resolves.toEqual({ type: 'BANK_ACCOUNT', id: 'bdv-ves', currency: 'VES', commissionRate: 0 });
    expect(prisma.bankAccount.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ isActive: true, id: 'bdv-ves' }),
      }),
    );
  });

  it('rejects a bank account whose currency differs from the payment line', async () => {
    prisma.bankAccount.findFirst.mockResolvedValue({ id: 'bancomer-usd', currency: 'USD' });
    await expect(
      service.resolve({
        ...base,
        method: 'transfer',
        currency: 'VES',
        destinationId: 'bancomer-usd',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('uses the default wallet from the payment method when no destination is sent', async () => {
    prisma.paymentMethod.findFirst.mockResolvedValue({
      type: 'DIGITAL',
      destinationType: 'WALLET',
      defaultWalletId: 'paypal-usd',
    });

    await expect(service.resolve({ ...base, method: 'digital', currency: 'USD' })).resolves.toEqual(
      { type: 'WALLET', id: 'paypal-usd', currency: 'USD', commissionRate: 0 },
    );
    expect(prisma.wallet.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'paypal-usd', isActive: true }),
      }),
    );
  });

  it('honours an explicit destination id and rejects an incompatible destination type', async () => {
    prisma.paymentMethod.findFirst.mockResolvedValue({
      type: 'CARD_POS',
      destinationType: 'BANK_ACCOUNT',
    });
    prisma.bankAccount.findFirst.mockResolvedValue({ id: 'banesco-ves', currency: 'VES' });

    await expect(
      service.resolve({
        ...base,
        method: 'CARD_POS',
        currency: 'VES',
        destinationType: 'BANK_ACCOUNT',
        destinationId: 'banesco-ves',
      }),
    ).resolves.toEqual({
      type: 'BANK_ACCOUNT',
      id: 'banesco-ves',
      currency: 'VES',
      commissionRate: 0,
    });

    await expect(
      service.resolve({
        ...base,
        method: 'CARD_POS',
        currency: 'VES',
        destinationType: 'WALLET',
        destinationId: 'paypal-usd',
      }),
    ).rejects.toThrow('destino');
  });

  it('normalizes legacy method names and VED currency', async () => {
    prisma.bankAccount.findFirst.mockResolvedValue({ id: 'bdv-ves', currency: 'VES' });
    await expect(
      service.resolve({
        ...base,
        method: 'mobile_payment',
        currency: 'VED',
        destinationId: 'bdv-ves',
      }),
    ).resolves.toEqual({ type: 'BANK_ACCOUNT', id: 'bdv-ves', currency: 'VES', commissionRate: 0 });
  });
});
