import { BankAccount } from './bank-account.entity';
import { CashMovement } from './cash-movement.entity';
import { CashRegister } from './cash-register.entity';
import { PaymentMethod } from './payment-method.entity';

export interface CashPaymentsRepository {
  createRegister(data: {
    tenantId: string;
    name: string;
    location?: string;
    currency: string;
    branchId?: string;
    code?: string;
  }): Promise<CashRegister>;
  findAllRegisters(tenantId: string): Promise<CashRegister[]>;
  findRegisterById(id: string, tenantId: string): Promise<CashRegister | null>;
  updateRegisterBalance(id: string, tenantId: string, delta: number): Promise<CashRegister>;
  softDeleteRegister(id: string, tenantId: string): Promise<void>;

  createPaymentMethod(data: {
    tenantId: string;
    name: string;
    type: string;
    destinationType?: string;
    commissionRate?: number;
    defaultAccountId?: string | null;
    defaultWalletId?: string | null;
    applyTransactionTax?: boolean;
    transactionTaxId?: string | null;
  }): Promise<PaymentMethod>;
  findAllPaymentMethods(tenantId: string): Promise<PaymentMethod[]>;
  updatePaymentMethod(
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
  ): Promise<PaymentMethod | null>;
  deletePaymentMethod(id: string, tenantId: string): Promise<void>;
  findActivePaymentMethodsByDefaultAccount(
    accountId: string,
    tenantId: string,
  ): Promise<PaymentMethod[]>;
  findActivePaymentMethodsByDefaultWallet(
    walletId: string,
    tenantId: string,
  ): Promise<PaymentMethod[]>;
  deactivatePaymentMethods(ids: string[], tenantId: string): Promise<void>;

  createMovement(data: {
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
  }): Promise<CashMovement>;
  findMovements(cashRegisterId: string): Promise<CashMovement[]>;

  // Bank Accounts
  createBankAccount(data: {
    tenantId: string;
    name: string;
    accountNumber: string;
    bankName: string;
    accountType: string;
    currency?: string;
    isActive?: boolean;
  }): Promise<BankAccount>;
  findAllBankAccounts(
    tenantId: string,
    options?: { includeInactive?: boolean },
  ): Promise<BankAccount[]>;
  findBankAccountById(id: string, tenantId: string): Promise<BankAccount | null>;
  updateBankAccount(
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
  ): Promise<BankAccount>;
  deleteBankAccount(id: string, tenantId: string): Promise<void>;
}
