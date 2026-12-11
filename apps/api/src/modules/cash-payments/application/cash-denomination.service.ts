import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { COUNT_TYPES, CountType } from '../domain/cash-session.entity';

export interface DenominationCountInput {
  currency: string;
  denomination: number;
  quantity: number;
}

@Injectable()
export class CashDenominationService {
  constructor(private readonly prisma: PrismaService) {}

  async listCatalog(tenantId: string, currency?: string, includeInactive = false) {
    const rows = await this.prisma.cashDenomination.findMany({
      where: {
        tenantId,
        ...(currency ? { currency: normalizeCurrency(currency) } : {}),
        ...(includeInactive ? {} : { isActive: true }),
      },
      orderBy: [{ currency: 'asc' }, { denomValue: 'desc' }],
    });
    return rows.map((row) => ({ ...row, denomValue: Number(row.denomValue) }));
  }

  async upsertCatalogEntry(
    tenantId: string,
    input: { currency: string; denomination: number; isActive?: boolean },
  ) {
    const currency = normalizeCurrency(input.currency);
    if (!(input.denomination > 0)) {
      throw new BadRequestException('Denomination must be positive');
    }
    const row = await this.prisma.cashDenomination.upsert({
      where: {
        tenantId_currency_denomValue: { tenantId, currency, denomValue: input.denomination },
      },
      create: {
        tenantId,
        currency,
        denomValue: input.denomination,
        isActive: input.isActive ?? true,
      },
      update: { isActive: input.isActive ?? true },
    });
    return { ...row, denomValue: Number(row.denomValue) };
  }

  async getCounts(tenantId: string, sessionId: string, countType?: CountType) {
    const rows = await this.prisma.cashDenominationCount.findMany({
      where: {
        tenantId,
        sessionId,
        ...(countType ? { countType } : {}),
      },
      orderBy: [{ currency: 'asc' }, { denomValue: 'desc' }],
    });
    return rows.map((row) => ({
      ...row,
      denomValue: Number(row.denomValue),
      subtotal: Number(row.subtotal),
    }));
  }

  async listAvailableForSession(tenantId: string, sessionId: string) {
    const catalog = await this.listCatalog(tenantId);
    let baseCounts = await this.getCounts(tenantId, sessionId, 'OPENING');
    if (baseCounts.length === 0) {
      const session = await this.prisma.posSession.findFirst({
        where: { id: sessionId, tenantId },
        select: { cashRegisterId: true },
      });
      const previousSession = session?.cashRegisterId
        ? await this.prisma.posSession.findFirst({
            where: {
              tenantId,
              cashRegisterId: session.cashRegisterId,
              status: 'closed',
              id: { not: sessionId },
            },
            orderBy: { closedAt: 'desc' },
            select: { id: true },
          })
        : null;
      if (previousSession) {
        baseCounts = await this.getCounts(tenantId, previousSession.id, 'CLOSING');
      }
    }
    if (baseCounts.length === 0) {
      return catalog.map((entry) => ({ ...entry, available: null }));
    }

    const availableByKey = new Map<string, number>();
    for (const count of baseCounts) {
      const key = `${normalizeCurrency(count.currency)}:${Number(count.denomValue)}`;
      availableByKey.set(key, (availableByKey.get(key) ?? 0) + Number(count.quantity));
    }
    const movements = await this.prisma.cashMovement.findMany({
      where: { sessionId },
      select: { type: true, currency: true, denominationBreakdown: true },
    });
    for (const movement of movements) {
      const breakdown = movement.denominationBreakdown;
      if (!breakdown || typeof breakdown !== 'object' || Array.isArray(breakdown)) continue;
      const sign = String(movement.type).toLowerCase() === 'in' ? 1 : -1;
      const currency = normalizeCurrency(movement.currency);
      for (const [denomination, rawQuantity] of Object.entries(
        breakdown as Record<string, unknown>,
      )) {
        const quantity = Number(rawQuantity);
        if (!Number.isFinite(quantity) || quantity === 0) continue;
        const key = `${currency}:${Number(denomination)}`;
        availableByKey.set(key, (availableByKey.get(key) ?? 0) + sign * quantity);
      }
    }

    return catalog.map((entry) => {
      const key = `${normalizeCurrency(entry.currency)}:${Number(entry.denomValue)}`;
      return { ...entry, available: Math.max(0, availableByKey.get(key) ?? 0) };
    });
  }

  async submitCounts(input: {
    tenantId: string;
    sessionId: string;
    userId: string;
    countType: CountType;
    counts: DenominationCountInput[];
  }) {
    if (!COUNT_TYPES.includes(input.countType)) {
      throw new BadRequestException('Invalid count type');
    }
    const session = await this.prisma.posSession.findFirst({
      where: { id: input.sessionId, tenantId: input.tenantId },
    });
    if (!session) throw new NotFoundException('Session not found');
    if (session.status !== 'open') throw new BadRequestException('Session is not open');

    const catalog = await this.listCatalog(input.tenantId);
    const countedByCurrency: Record<string, number> = {};
    let lines = 0;

    for (const count of input.counts) {
      const currency = normalizeCurrency(count.currency);
      if (!(count.denomination > 0)) {
        throw new BadRequestException('Denomination must be positive');
      }
      if (!Number.isInteger(count.quantity) || count.quantity < 0) {
        throw new BadRequestException('Quantity must be a non-negative integer');
      }
      const allowed = catalog.some(
        (entry) =>
          entry.currency === currency && Math.abs(entry.denomValue - count.denomination) < 1e-6,
      );
      if (!allowed) {
        throw new BadRequestException(
          `Denomination ${count.denomination} is not active for ${currency}`,
        );
      }
      const subtotal = this.round2(count.denomination * count.quantity);
      await this.prisma.cashDenominationCount.upsert({
        where: {
          sessionId_countType_currency_denomValue: {
            sessionId: input.sessionId,
            countType: input.countType,
            currency,
            denomValue: count.denomination,
          },
        },
        create: {
          tenantId: input.tenantId,
          sessionId: input.sessionId,
          denominationId: catalog.find(
            (entry) =>
              entry.currency === currency && Math.abs(entry.denomValue - count.denomination) < 1e-6,
          )?.id,
          currency,
          denomValue: count.denomination,
          quantity: count.quantity,
          subtotal,
          countType: input.countType,
          countedById: input.userId,
        },
        update: {
          quantity: count.quantity,
          subtotal,
          countedById: input.userId,
        },
      });
      countedByCurrency[currency] = this.round2((countedByCurrency[currency] ?? 0) + subtotal);
      lines += 1;
    }

    if (input.countType === 'CLOSING') {
      await this.prisma.posSession.update({
        where: { id: input.sessionId },
        data: { countsSubmittedAt: new Date(), countedByCurrency },
      });
    }

    return { sessionId: input.sessionId, countType: input.countType, lines, countedByCurrency };
  }

  private round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }
}
