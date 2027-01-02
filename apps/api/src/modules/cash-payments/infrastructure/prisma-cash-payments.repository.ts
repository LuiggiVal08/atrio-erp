import { Injectable, NotFoundException } from '@nestjs/common';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { BankAccount } from '../domain/bank-account.entity';
import { CashMovement } from '../domain/cash-movement.entity';
import { CashPaymentsRepository } from '../domain/cash-payments.repository.interface';
import { CashRegister } from '../domain/cash-register.entity';
import {
  PaymentMethod,
  DEFAULT_DESTINATION_FOR_METHOD_TYPE,
  normalizePaymentDestinationType,
  normalizePaymentMethodType,
} from '../domain/payment-method.entity';

@Injectable()
export class PrismaCashPaymentsRepository implements CashPaymentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createRegister(data: {
    tenantId: string;
    name: string;
    location?: string;
    currency: string;
    branchId?: string;
    code?: string;
  }): Promise<CashRegister> {
    const r = await this.prisma.cashRegister.create({
      data: {
        tenantId: data.tenantId,
        name: data.name,
        location: data.location,
        currency: data.currency,
        branchId: data.branchId!,
        code: data.code ?? '',
      },
      include: { branch: true },
    });
    return new CashRegister(
      r.id,
      r.tenantId,
      r.name,
      r.location,
      Number(r.balance),
      r.currency,
      r.isActive,
      r.createdAt,
      r.updatedAt,
      r.branchId,
      r.code,
      r.branch?.name,
    );
  }

  async findAllRegisters(tenantId: string): Promise<CashRegister[]> {
    const records = await this.prisma.cashRegister.findMany({
      where: { tenantId },
      include: { branch: true },
      orderBy: [{ branch: { name: 'asc' } }, { code: 'asc' }],
    });
    return records.map(
      (r) =>
        new CashRegister(
          r.id,
          r.tenantId,
          r.name,
          r.location,
          Number(r.balance),
          r.currency,
          r.isActive,
          r.createdAt,
          r.updatedAt,
          r.branchId,
          r.code,
          r.branch?.name,
        ),
    );
  }

  async findRegisterById(id: string, tenantId: string): Promise<CashRegister | null> {
    const r = await this.prisma.cashRegister.findUnique({
      where: { id, tenantId },
      include: { branch: true },
    });
    if (!r) return null;
    return new CashRegister(
      r.id,
      r.tenantId,
      r.name,
      r.location,
      Number(r.balance),
      r.currency,
      r.isActive,
      r.createdAt,
      r.updatedAt,
      r.branchId,
      r.code,
      r.branch?.name,
    );
  }

  async updateRegisterBalance(id: string, tenantId: string, delta: number): Promise<CashRegister> {
    const r = await this.prisma.cashRegister.update({
      where: { id, tenantId },
      data: { balance: { increment: delta } },
      include: { branch: true },
    });
    return new CashRegister(
      r.id,
      r.tenantId,
      r.name,
      r.location,
      Number(r.balance),
      r.currency,
      r.isActive,
      r.createdAt,
      r.updatedAt,
      r.branchId,
      r.code,
      r.branch?.name,
    );
  }

  async softDeleteRegister(id: string, tenantId: string): Promise<void> {
    const result = await this.prisma.cashRegister.updateMany({
      where: { id, tenantId },
      data: { isActive: false },
    });
    if (result.count === 0) {
      throw new NotFoundException('Cash register not found');
    }
  }

  private destinationFor(type: string, explicit?: string) {
    const explicitType = normalizePaymentDestinationType(explicit);
    if (explicitType) return explicitType;
    const normalized = normalizePaymentMethodType(type) ?? 'OTHER';
    return DEFAULT_DESTINATION_FOR_METHOD_TYPE[normalized];
  }

  private toPaymentMethod(r: any): PaymentMethod {
    return new PaymentMethod(
      r.id,
      r.tenantId,
      r.name,
      normalizePaymentMethodType(r.type) ?? 'OTHER',
      r.currency,
      r.commissionRate,
      r.isActive,
      r.createdAt,
      normalizePaymentDestinationType(r.destinationType) ?? this.destinationFor(r.type),
      r.defaultAccountId ?? null,
      r.defaultWalletId ?? null,
      r.isSystem ?? false,
      Boolean(r.applyTransactionTax),
      r.transactionTaxId ?? null,
    );
  }

  async createPaymentMethod(data: {
    tenantId: string;
    name: string;
    type: string;
    destinationType?: string;
    commissionRate?: number;
    defaultAccountId?: string | null;
    defaultWalletId?: string | null;
    applyTransactionTax?: boolean;
    transactionTaxId?: string | null;
  }): Promise<PaymentMethod> {
    const r = await this.prisma.paymentMethod.create({
      data: {
        tenantId: data.tenantId,
        name: data.name,
        type: normalizePaymentMethodType(data.type) ?? 'OTHER',
        currency: '',
        destinationType: this.destinationFor(data.type, data.destinationType),
        commissionRate: data.commissionRate,
        defaultAccountId: data.defaultAccountId ?? null,
        defaultWalletId: data.defaultWalletId ?? null,
        applyTransactionTax: data.applyTransactionTax ?? false,
        transactionTaxId: data.transactionTaxId ?? null,
      } as any,
    });
    return this.toPaymentMethod(r);
  }

  async findAllPaymentMethods(tenantId: string): Promise<PaymentMethod[]> {
    const records = await this.prisma.paymentMethod.findMany({ where: { tenantId } });
    return records.map((r) => this.toPaymentMethod(r));
  }

  async updatePaymentMethod(
    id: string,
    tenantId: string,
    data: Partial<{
      name: string;
      type: string;
      destinationType: string;
      commissionRate: number | null;
      isActive: boolean;
      defaultAccountId: string | null;
      defaultWalletId: string | null;
      applyTransactionTax: boolean;
      transactionTaxId: string | null;
    }>,
  ): Promise<PaymentMethod | null> {
    const normalized = {
      ...data,
      ...(data.type ? { type: normalizePaymentMethodType(data.type) ?? 'OTHER' } : {}),
      ...(data.destinationType
        ? { destinationType: this.destinationFor(data.type ?? '', data.destinationType) }
        : {}),
    };
    const updated = await this.prisma.paymentMethod.updateMany({
      where: { id, tenantId },
      data: normalized as any,
    });
    if (updated.count === 0) return null;

    const record = await this.prisma.paymentMethod.findFirst({ where: { id, tenantId } });
    if (!record) return null;
    return this.toPaymentMethod(record);
  }

  async deletePaymentMethod(id: string, tenantId: string): Promise<void> {
    await this.prisma.paymentMethod.delete({ where: { id, tenantId } });
  }

  async findActivePaymentMethodsByDefaultAccount(
    accountId: string,
    tenantId: string,
  ): Promise<PaymentMethod[]> {
    const records = await this.prisma.paymentMethod.findMany({
      where: { tenantId, defaultAccountId: accountId, isActive: true },
    });
    return records.map((r) => this.toPaymentMethod(r));
  }

  async findActivePaymentMethodsByDefaultWallet(
    walletId: string,
    tenantId: string,
  ): Promise<PaymentMethod[]> {
    const records = await this.prisma.paymentMethod.findMany({
      where: { tenantId, defaultWalletId: walletId, isActive: true },
    });
    return records.map((r) => this.toPaymentMethod(r));
  }

  async deactivatePaymentMethods(ids: string[], tenantId: string): Promise<void> {
    if (ids.length === 0) return;
    await this.prisma.paymentMethod.updateMany({
      where: { id: { in: ids }, tenantId },
      data: { isActive: false },
    });
  }

  async createMovement(data: {
    cashRegisterId: string;
    type: 'in' | 'out';
    amount: number;
    currency?: string;
    exchangeRate?: number;
    baseAmount?: number;
    currencyRateId?: string | null;
    rateReason?: string;
    appliedDocumentAmount?: number;
    paymentMethod?: string;
    sessionId?: string;
    referenceType?: string;
    referenceId?: string;
    description?: string;
    userId: string;
    category?: string;
    receiptName?: string;
  }): Promise<CashMovement> {
    const r = await this.prisma.cashMovement.create({
      data: {
        registerId: data.cashRegisterId,
        type: data.type,
        amount: data.amount,
        currency: normalizeCurrency(data.currency),
        exchangeRate: data.exchangeRate ?? 1,
        baseAmount: data.baseAmount ?? data.amount,
        currencyRateId: data.currencyRateId ?? null,
        rateReason: data.rateReason ?? null,
        appliedDocumentAmount: data.appliedDocumentAmount ?? data.amount,
        paymentMethod: data.paymentMethod ?? 'cash',
        sessionId: data.sessionId ?? null,
        referenceType: data.referenceType ?? null,
        referenceId: data.referenceId ?? null,
        description: data.description ?? null,
        userId: data.userId,
        category: data.category ?? null,
        receiptName: data.receiptName ?? null,
      },
    });
    return new CashMovement(
      r.id,
      r.registerId,
      r.type as any,
      Number(r.amount),
      r.referenceType,
      r.referenceId,
      r.description,
      r.createdAt,
      r.userId,
      r.currency,
      Number(r.exchangeRate),
      Number(r.baseAmount),
      r.paymentMethod,
      r.category,
      r.receiptName,
    );
  }

  async findMovements(registerId: string): Promise<CashMovement[]> {
    const records = await this.prisma.cashMovement.findMany({
      where: { registerId },
      orderBy: { createdAt: 'desc' },
    });
    return records.map(
      (r) =>
        new CashMovement(
          r.id,
          r.registerId,
          r.type as any,
          Number(r.amount),
          r.referenceType,
          r.referenceId,
          r.description,
          r.createdAt,
          r.userId,
          r.currency,
          Number(r.exchangeRate),
          Number(r.baseAmount),
          r.paymentMethod,
          r.category,
          r.receiptName,
        ),
    );
  }

  // Bank Accounts
  async createBankAccount(data: {
    tenantId: string;
    name: string;
    accountNumber: string;
    bankName: string;
    accountType: string;
    currency?: string;
    isActive?: boolean;
  }): Promise<BankAccount> {
    const r = await this.prisma.bankAccount.create({
      data: { ...data, currency: normalizeCurrency(data.currency) },
    });
    return new BankAccount(
      r.id,
      r.tenantId,
      r.name,
      r.accountNumber,
      r.bankName,
      r.accountType,
      r.currency,
      Number(r.balance),
      r.isActive,
      r.createdAt,
      r.updatedAt,
    );
  }

  async findAllBankAccounts(
    tenantId: string,
    options?: { includeInactive?: boolean },
  ): Promise<BankAccount[]> {
    const records = await this.prisma.bankAccount.findMany({
      where: options?.includeInactive ? { tenantId } : { tenantId, isActive: true },
    });
    return records.map(
      (r) =>
        new BankAccount(
          r.id,
          r.tenantId,
          r.name,
          r.accountNumber,
          r.bankName,
          r.accountType,
          r.currency,
          Number(r.balance),
          r.isActive,
          r.createdAt,
          r.updatedAt,
        ),
    );
  }

  async findBankAccountById(id: string, tenantId: string): Promise<BankAccount | null> {
    const where = { id, tenantId };
    const r = await this.prisma.bankAccount.findUnique({ where });
    if (!r) return null;
    return new BankAccount(
      r.id,
      r.tenantId,
      r.name,
      r.accountNumber,
      r.bankName,
      r.accountType,
      r.currency,
      Number(r.balance),
      r.isActive,
      r.createdAt,
      r.updatedAt,
    );
  }

  async updateBankAccount(
    id: string,
    tenantId: string,
    data: Partial<{
      name: string;
      accountNumber: string;
      bankName: string;
      accountType: string;
      currency: string;
      isActive: boolean;
      balance: number;
    }>,
  ): Promise<BankAccount> {
    const r = await this.prisma.bankAccount.update({
      where: { id, tenantId },
      data: { ...data, ...(data.currency ? { currency: normalizeCurrency(data.currency) } : {}) },
    });
    return new BankAccount(
      r.id,
      r.tenantId,
      r.name,
      r.accountNumber,
      r.bankName,
      r.accountType,
      r.currency,
      Number(r.balance),
      r.isActive,
      r.createdAt,
      r.updatedAt,
    );
  }

  async deleteBankAccount(id: string, tenantId: string): Promise<void> {
    await this.prisma.bankAccount.update({ where: { id, tenantId }, data: { isActive: false } });
  }
}
