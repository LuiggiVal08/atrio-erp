import {
  BadRequestException,
  ConflictException,
  Injectable,
  Inject,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { CashPaymentsRepository } from '../domain/cash-payments.repository.interface';
import { parseMovementDateRange } from './movement-date-filter.helper';
import { resolveMovementReferences } from './movement-reference.helper';

@Injectable()
export class BankAccountService {
  constructor(
    @Inject('CashPaymentsRepository') private readonly repo: CashPaymentsRepository,
    private readonly prisma: PrismaService,
    @Optional() private readonly idempotency?: OperationIdempotencyService,
  ) {}

  async create(data: {
    tenantId: string;
    name: string;
    accountNumber: string;
    bankName: string;
    accountType: string;
    currency?: string;
    isActive?: boolean;
  }) {
    return this.repo.createBankAccount(data);
  }

  async findAll(tenantId: string, options?: { includeInactive?: boolean }) {
    return this.repo.findAllBankAccounts(tenantId, options);
  }

  async findById(id: string, tenantId: string) {
    const account = await this.repo.findBankAccountById(id, tenantId);
    if (!account) throw new NotFoundException('Bank account not found');
    return account;
  }

  async registerOutflow(
    tenantId: string,
    id: string,
    data: { amount: number; description?: string; operationId?: string },
    userId: string,
  ) {
    if (!Number.isFinite(data.amount) || data.amount <= 0) {
      throw new BadRequestException('Amount must be positive');
    }
    const amount = Math.round((data.amount + Number.EPSILON) * 100) / 100;
    if (amount <= 0) throw new BadRequestException('Amount must be positive');

    const operationId = data.operationId?.trim();
    const claim =
      operationId && this.idempotency
        ? {
            tenantId,
            operationType: 'bank_account.outflow',
            operationId,
            payloadHash: OperationIdempotencyService.hashPayload({
              tenantId,
              bankAccountId: id,
              amount,
              description: data.description?.trim() || null,
              userId,
            }),
          }
        : null;

    if (claim) {
      const { replay, resultRef } = await this.idempotency!.claim(claim);
      if (replay) {
        if (!resultRef) throw new ConflictException('operationId is still being processed');
        const cached = OperationIdempotencyService.parseResult<any>(resultRef);
        if (cached) return cached;
        throw new ConflictException('operationId was already used for a different result');
      }
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const account = await tx.bankAccount.findFirst({
          where: { id, tenantId, isActive: true },
        });
        if (!account) throw new NotFoundException('Active bank account not found for this tenant');

        const debited = await tx.bankAccount.updateMany({
          where: { id, tenantId, isActive: true, balance: { gte: amount } },
          data: { balance: { decrement: amount } },
        });
        if (debited.count !== 1) throw new BadRequestException('Insufficient bank account balance');

        return tx.bankMovement.create({
          data: {
            tenantId,
            bankAccountId: id,
            type: 'out',
            amount,
            currency: account.currency,
            exchangeRate: 1,
            accountAmount: amount,
            referenceType: 'manual',
            referenceId: null,
            paymentMethod: 'manual',
            idempotencyKey: operationId ?? null,
            description: data.description?.trim() || null,
            userId,
          },
        });
      });

      if (claim) await this.idempotency!.complete(claim, JSON.stringify(result));
      return result;
    } catch (error) {
      if (claim) await this.idempotency!.release(claim);
      throw error;
    }
  }

  async findMovements(
    tenantId: string,
    id: string,
    reference?: string,
    from?: string,
    to?: string,
  ) {
    const account = await this.repo.findBankAccountById(id, tenantId);
    if (!account || account.tenantId !== tenantId) {
      throw new NotFoundException('Bank account not found');
    }

    const range = parseMovementDateRange(from, to);

    const movements = await this.prisma.bankMovement.findMany({
      where: { tenantId, bankAccountId: id },
      orderBy: { createdAt: 'desc' },
    });

    const references = await resolveMovementReferences(this.prisma, {
      tenantId,
      destinationType: 'BANK_ACCOUNT',
      destinationId: id,
      movements,
    });

    const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
    let running = account.balance;
    const rows = movements.map((movement) => {
      const accountAmount = Number(movement.accountAmount);
      const signed = movement.type === 'in' ? accountAmount : -accountAmount;
      const balanceAfter = round2(running);
      running -= signed;
      const resolved = references.get(movement.id);
      return {
        id: movement.id,
        type: movement.type,
        amount: Number(movement.amount),
        currency: movement.currency,
        exchangeRate: Number(movement.exchangeRate),
        accountAmount,
        balanceAfter,
        referenceType: movement.referenceType,
        referenceId: movement.referenceId,
        documentNumber: resolved?.documentNumber ?? null,
        paymentReference: resolved?.paymentReference ?? null,
        reference: resolved?.reference ?? movement.description ?? '',
        paymentMethod: movement.paymentMethod,
        description: movement.description,
        createdAt: movement.createdAt,
      };
    });

    const term = reference?.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (range?.from && row.createdAt < range.from) return false;
      if (range?.to && row.createdAt > range.to) return false;
      if (!term) return true;
      return [row.paymentReference, row.documentNumber, row.reference, row.description]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLowerCase().includes(term));
    });

    return {
      account,
      movements: filtered,
    };
  }

  async update(
    id: string,
    tenantId: string,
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
    const account = await this.repo.findBankAccountById(id, tenantId);
    if (!account) throw new NotFoundException('Bank account not found');
    if (data.isActive === false && account.isActive) {
      const linked = await this.repo.findActivePaymentMethodsByDefaultAccount(id, tenantId);
      if (linked.length > 0 && options?.deactivateLinkedPaymentMethods) {
        await this.repo.deactivatePaymentMethods(
          linked.map((m) => m.id),
          tenantId,
        );
      }
    }
    return this.repo.updateBankAccount(id, tenantId, data);
  }

  async delete(id: string, tenantId: string) {
    const account = await this.repo.findBankAccountById(id, tenantId);
    if (!account) throw new NotFoundException('Bank account not found');
    await this.repo.deleteBankAccount(id, tenantId);
  }
}
