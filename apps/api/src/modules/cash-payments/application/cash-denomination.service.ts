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
    return this.prisma.cashDenomination.findMany({
      where: {
        tenantId,
        ...(currency ? { currency: normalizeCurrency(currency) } : {}),
        ...(includeInactive ? {} : { isActive: true }),
      },
      orderBy: [{ currency: 'asc' }, { denomValue: 'desc' }],
    });
  }

  async upsertCatalogEntry(
    tenantId: string,
    input: { currency: string; denomination: number; isActive?: boolean },
  ) {
    const currency = normalizeCurrency(input.currency);
    if (!(input.denomination > 0)) {
      throw new BadRequestException('Denomination must be positive');
    }
    return this.prisma.cashDenomination.upsert({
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
  }

  async getCounts(tenantId: string, sessionId: string, countType?: CountType) {
    return this.prisma.cashDenominationCount.findMany({
      where: {
        tenantId,
        sessionId,
        ...(countType ? { countType } : {}),
      },
      orderBy: [{ currency: 'asc' }, { denomValue: 'desc' }],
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
          entry.currency === currency &&
          Math.abs(entry.denomValue - count.denomination) < 1e-6,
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
              entry.currency === currency &&
              Math.abs(entry.denomValue - count.denomination) < 1e-6,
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
