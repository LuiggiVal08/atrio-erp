import { describe, expect, it } from 'vitest';

import { bankAccountFormSchema } from '@/shared/validation/bank-account';
import { paymentMethodFormSchema } from '@/shared/validation/payment-method';

describe('payment configuration validation', () => {
  it('accepts a complete bank account and rejects one without bank details', () => {
    expect(
      bankAccountFormSchema.safeParse({
        kind: 'BANK',
        name: 'Cuenta principal',
        currency: 'VES',
        isActive: true,
        bankName: 'Banco de Venezuela',
        accountNumber: '0001',
        accountType: 'checking',
      }).success,
    ).toBe(true);

    expect(
      bankAccountFormSchema.safeParse({
        kind: 'BANK',
        name: 'Cuenta principal',
        currency: 'VES',
        isActive: true,
      }).success,
    ).toBe(false);
  });

  it('accepts a wallet with provider and rejects one without it', () => {
    expect(
      bankAccountFormSchema.safeParse({
        kind: 'WALLET',
        name: 'Zelle negocio',
        currency: 'USD',
        isActive: true,
        provider: 'ZELLE',
        reference: '0424-1234567',
      }).success,
    ).toBe(true);

    expect(
      bankAccountFormSchema.safeParse({
        kind: 'WALLET',
        name: 'Zelle negocio',
        currency: 'USD',
        isActive: true,
      }).success,
    ).toBe(false);
  });

  it('rejects destinations that do not match the payment method type', () => {
    expect(
      paymentMethodFormSchema.safeParse({
        name: 'Efectivo',
        type: 'CASH',
        destinationType: 'WALLET',
        commissionPercent: 0,
        isActive: true,
      }).success,
    ).toBe(false);
  });

  it('accepts defaults only for their matching destination', () => {
    expect(
      paymentMethodFormSchema.safeParse({
        name: 'Transferencia',
        type: 'TRANSFER',
        destinationType: 'BANK_ACCOUNT',
        commissionPercent: 1.5,
        defaultAccountId: 'account-1',
        isActive: true,
      }).success,
    ).toBe(true);

    expect(
      paymentMethodFormSchema.safeParse({
        name: 'Transferencia',
        type: 'TRANSFER',
        destinationType: 'BANK_ACCOUNT',
        commissionPercent: 1.5,
        defaultWalletId: 'wallet-1',
        isActive: true,
      }).success,
    ).toBe(false);
  });

  it('keeps commission in the UI percentage range', () => {
    expect(
      paymentMethodFormSchema.safeParse({
        name: 'Punto',
        type: 'CARD_POS',
        destinationType: 'BANK_ACCOUNT',
        commissionPercent: 100,
        isActive: true,
      }).success,
    ).toBe(true);

    expect(
      paymentMethodFormSchema.safeParse({
        name: 'Punto',
        type: 'CARD_POS',
        destinationType: 'BANK_ACCOUNT',
        commissionPercent: 101,
        isActive: true,
      }).success,
    ).toBe(false);
  });
});
