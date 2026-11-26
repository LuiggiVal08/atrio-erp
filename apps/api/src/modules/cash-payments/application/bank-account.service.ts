import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { CashPaymentsRepository } from '../domain/cash-payments.repository.interface';

@Injectable()
export class BankAccountService {
  constructor(@Inject('CashPaymentsRepository') private readonly repo: CashPaymentsRepository) {}

  async create(data: {
    tenantId: string; name: string; accountNumber: string; bankName: string;
    accountType: string; currency?: string; isActive?: boolean;
  }) {
    return this.repo.createBankAccount(data);
  }

  async findAll(tenantId: string, options?: { includeInactive?: boolean }) {
    return this.repo.findAllBankAccounts(tenantId, options);
  }

  async findById(id: string) {
    const account = await this.repo.findBankAccountById(id);
    if (!account) throw new NotFoundException('Bank account not found');
    return account;
  }

  async update(
    id: string,
    data: {
      name?: string;
      accountNumber?: string;
      bankName?: string;
      accountType?: string;
      currency?: string;
      isActive?: boolean;
    },
    options?: { deactivateLinkedPaymentMethods?: boolean },
  ) {
    const account = await this.repo.findBankAccountById(id);
    if (!account) throw new NotFoundException('Bank account not found');
    if (data.isActive === false && account.isActive) {
      const linked = await this.repo.findActivePaymentMethodsByDefaultAccount(id, account.tenantId);
      if (linked.length > 0 && options?.deactivateLinkedPaymentMethods) {
        await this.repo.deactivatePaymentMethods(linked.map((m) => m.id), account.tenantId);
      }
    }
    return this.repo.updateBankAccount(id, data);
  }

  async delete(id: string) {
    const account = await this.repo.findBankAccountById(id);
    if (!account) throw new NotFoundException('Bank account not found');
    await this.repo.deleteBankAccount(id);
  }
}
