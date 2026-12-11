import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

type BalanceClient = PrismaService | Prisma.TransactionClient;

export interface CashBalanceAdjustment {
  tenantId: string;
  registerId: string;
  currency: string;
  delta: number;
  baseDelta?: number;
  client?: BalanceClient;
}

@Injectable()
export class CashBalanceService {
  constructor(private readonly prisma: PrismaService) {}

  async getBalances(tenantId: string, registerId: string): Promise<Record<string, number>> {
    const rows = await this.prisma.cashRegisterBalance.findMany({
      where: { tenantId, registerId },
    });
    return rows.reduce<Record<string, number>>((acc, row) => {
      acc[row.currency] = this.round2(Number(row.balance));
      return acc;
    }, {});
  }

  async getBalance(tenantId: string, registerId: string, currency: string): Promise<number> {
    const normalized = normalizeCurrency(currency);
    const row = await this.prisma.cashRegisterBalance.findUnique({
      where: { registerId_currency: { registerId, currency: normalized } },
    });
    return this.round2(Number(row?.balance ?? 0));
  }

  async setBalances(
    tenantId: string,
    registerId: string,
    balances: Array<{ currency: string; amount: number }>,
    client?: BalanceClient,
  ): Promise<void> {
    const db = client ?? this.prisma;
    for (const balance of balances) {
      const amount = this.round2(balance.amount);
      if (amount < 0) {
        throw new BadRequestException('Opening cash balances cannot be negative');
      }
      await db.cashRegisterBalance.upsert({
        where: {
          registerId_currency: {
            registerId,
            currency: normalizeCurrency(balance.currency),
          },
        },
        create: {
          tenantId,
          registerId,
          currency: normalizeCurrency(balance.currency),
          balance: amount,
        },
        update: { balance: amount },
      });
    }
  }

  async assertSufficient(
    tenantId: string,
    registerId: string,
    currency: string,
    amount: number,
    client?: BalanceClient,
  ): Promise<void> {
    if (amount <= 0) return;
    const available = client
      ? await (async () => {
          const row = await client.cashRegisterBalance.findUnique({
            where: {
              registerId_currency: { registerId, currency: normalizeCurrency(currency) },
            },
          });
          return this.round2(Number(row?.balance ?? 0));
        })()
      : await this.getBalance(tenantId, registerId, currency);
    if (available + 1e-9 < amount) {
      throw new BadRequestException(
        `Insufficient ${normalizeCurrency(currency)} cash register balance`,
      );
    }
  }

  async adjust(input: CashBalanceAdjustment): Promise<number> {
    const client = input.client ?? this.prisma;
    const currency = normalizeCurrency(input.currency);
    const delta = this.round2(input.delta);
    if (delta < 0) {
      await this.assertSufficient(input.tenantId, input.registerId, currency, -delta, client);
    }
    const row = await client.cashRegisterBalance.upsert({
      where: { registerId_currency: { registerId: input.registerId, currency } },
      create: {
        tenantId: input.tenantId,
        registerId: input.registerId,
        currency,
        balance: delta,
      },
      update: { balance: { increment: delta } },
    });
    if (input.baseDelta !== undefined && input.baseDelta !== 0) {
      await client.cashRegister.update({
        where: { id: input.registerId },
        data: { balance: { increment: this.round2(input.baseDelta) } },
      });
    }
    return this.round2(Number(row.balance));
  }

  private round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }
}
