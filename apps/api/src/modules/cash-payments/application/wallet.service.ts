import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { WALLET_PROVIDERS, type WalletProvider } from '../infrastructure/dto/cash-payments.dto';
import { PrismaCashPaymentsRepository } from '../infrastructure/prisma-cash-payments.repository';
import { parseMovementDateRange } from './movement-date-filter.helper';
import { resolveMovementReferences } from './movement-reference.helper';

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: PrismaCashPaymentsRepository,
    @Optional() private readonly idempotency?: OperationIdempotencyService,
  ) {}

  findAll(tenantId: string, options?: { includeInactive?: boolean }) {
    return this.prisma.wallet.findMany({
      where: options?.includeInactive ? { tenantId } : { tenantId, isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async findById(id: string, tenantId: string) {
    const wallet = await this.prisma.wallet.findUnique({ where: { id, tenantId } });
    if (!wallet) throw new NotFoundException('Wallet not found');
    return wallet;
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
            operationType: 'wallet.outflow',
            operationId,
            payloadHash: OperationIdempotencyService.hashPayload({
              tenantId,
              walletId: id,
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
        const wallet = await tx.wallet.findFirst({
          where: { id, tenantId, isActive: true },
        });
        if (!wallet) throw new NotFoundException('Active wallet not found for this tenant');

        const debited = await tx.wallet.updateMany({
          where: { id, tenantId, isActive: true, balance: { gte: amount } },
          data: { balance: { decrement: amount } },
        });
        if (debited.count !== 1) throw new BadRequestException('Insufficient wallet balance');

        return tx.walletMovement.create({
          data: {
            tenantId,
            walletId: id,
            type: 'out',
            amount,
            currency: wallet.currency,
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
    const wallet = await this.prisma.wallet.findUnique({ where: { id } });
    if (!wallet || wallet.tenantId !== tenantId) {
      throw new NotFoundException('Wallet not found');
    }

    const range = parseMovementDateRange(from, to);

    const movements = await this.prisma.walletMovement.findMany({
      where: { tenantId, walletId: id },
      orderBy: { createdAt: 'desc' },
    });

    const references = await resolveMovementReferences(this.prisma, {
      tenantId,
      destinationType: 'WALLET',
      destinationId: id,
      movements,
    });

    const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
    let running = Number(wallet.balance);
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
      account: wallet,
      movements: filtered,
    };
  }

  async create(
    tenantId: string,
    data: {
      name: string;
      provider?: WalletProvider;
      reference?: string;
      currency?: string;
      isActive?: boolean;
    },
  ) {
    const provider = data.provider ?? 'OTHER';
    if (!WALLET_PROVIDERS.includes(provider)) {
      throw new BadRequestException('Proveedor de billetera no válido');
    }
    return this.prisma.wallet.create({
      data: {
        tenantId,
        name: data.name,
        provider,
        reference: data.reference?.trim() || null,
        currency: normalizeCurrency(data.currency ?? 'USD'),
        isActive: data.isActive ?? true,
      },
    });
  }

  async update(
    id: string,
    tenantId: string,
    data: {
      name?: string;
      provider?: WalletProvider;
      reference?: string;
      currency?: string;
      isActive?: boolean;
    },
    options?: { deactivateLinkedPaymentMethods?: boolean },
  ) {
    const wallet = await this.findById(id, tenantId);
    if (data.isActive === false && wallet.isActive) {
      const linked = await this.repo.findActivePaymentMethodsByDefaultWallet(id, tenantId);
      if (linked.length > 0 && options?.deactivateLinkedPaymentMethods) {
        await this.repo.deactivatePaymentMethods(
          linked.map((m) => m.id),
          tenantId,
        );
      }
    }
    return this.prisma.wallet.update({
      where: { id, tenantId },
      data: {
        ...data,
        ...(data.provider ? { provider: data.provider } : {}),
        ...(data.reference !== undefined ? { reference: data.reference.trim() || null } : {}),
        ...(data.currency ? { currency: normalizeCurrency(data.currency) } : {}),
      },
    });
  }

  async delete(id: string, tenantId: string) {
    await this.findById(id, tenantId);
    await this.prisma.wallet.update({ where: { id, tenantId }, data: { isActive: false } });
  }
}
