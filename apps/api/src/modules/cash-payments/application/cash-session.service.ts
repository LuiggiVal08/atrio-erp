import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CashBalanceService } from './cash-balance.service';
import { computeExpectedByCurrency, resolveRateFromRows, type CurrencyMap } from './cash-expected';
import {
  CASH_SESSION_STATUS,
  fromStoredSessionStatus,
  toStoredSessionStatus,
} from '../domain/cash-session.entity';

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

@Injectable()
export class CashSessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balances: CashBalanceService,
  ) {}

  async open(input: {
    tenantId: string;
    cashRegisterId: string;
    userId: string;
    openingBalance: number;
    openingBalances?: Array<{ currency: string; amount: number }>;
    openingDenominations?: unknown;
    blindClose?: boolean;
  }) {
    const register = await this.prisma.cashRegister.findFirst({
      where: { id: input.cashRegisterId, tenantId: input.tenantId },
    });
    if (!register) throw new NotFoundException('Cash register not found');
    if (!register.isActive) throw new BadRequestException('Cash register is not active');

    const openForRegister = await this.prisma.posSession.findFirst({
      where: { tenantId: input.tenantId, cashRegisterId: input.cashRegisterId, status: 'open' },
    });
    if (openForRegister) throw new BadRequestException('A session is already open for this register');
    const openForUser = await this.prisma.posSession.findFirst({
      where: { tenantId: input.tenantId, userId: input.userId, status: 'open' },
    });
    if (openForUser) throw new BadRequestException('Ya tiene una caja abierta');

    let openingBalances = input.openingBalances ?? [];
    if (openingBalances.length === 0 && input.openingDenominations) {
      openingBalances = await this.openingBalancesFromDenominations(
        input.tenantId,
        input.openingDenominations,
      );
    }
    const openingByCurrency = openingBalances.reduce<CurrencyMap>((acc, item) => {
      acc[normalizeCurrency(item.currency)] = round2(item.amount);
      return acc;
    }, {});
    if (Object.keys(openingByCurrency).length === 0) {
      openingByCurrency[normalizeCurrency(register.currency)] = round2(input.openingBalance);
    }

    try {
      const session = await this.prisma.posSession.create({
        data: {
          tenantId: input.tenantId,
          cashRegisterId: input.cashRegisterId,
          userId: input.userId,
          openingBalance: round2(input.openingBalance),
          openingByCurrency,
          openingDenominations: input.openingDenominations ?? undefined,
          blindClose: input.blindClose ?? true,
          status: 'open',
        },
      });
      await this.balances.setBalances(
        input.tenantId,
        input.cashRegisterId,
        Object.entries(openingByCurrency).map(([currency, amount]) => ({ currency, amount })),
      );
      return { ...session, status: fromStoredSessionStatus(session.status) };
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new BadRequestException('A session is already open for this register or user');
      }
      throw error;
    }
  }

  async close(input: {
    tenantId: string;
    sessionId: string;
    justificationNote?: string;
    countedBalances?: CurrencyMap;
  }) {
    const session = await this.prisma.posSession.findFirst({
      where: { id: input.sessionId, tenantId: input.tenantId },
    });
    if (!session) throw new NotFoundException('Session not found');
    if (session.status !== 'open') throw new BadRequestException('Session is not open');

    const expectedByCurrency = await this.computeExpected(session);
    const countedByCurrency = await this.computeCounted(
      session.id,
      session.tenantId,
      input.countedBalances,
    );
    if (session.blindClose && !session.countsSubmittedAt) {
      throw new BadRequestException('Debe registrar el conteo físico antes de cerrar el turno');
    }
    if (Object.keys(countedByCurrency).length === 0) {
      throw new BadRequestException('El conteo físico por denominación es obligatorio');
    }

    const tolerance = await this.getTolerance(session.tenantId, session.closeTolerance);
    const differenceByCurrency = Object.keys(expectedByCurrency).reduce<CurrencyMap>((acc, code) => {
      acc[code] = round2((countedByCurrency[code] ?? 0) - expectedByCurrency[code]);
      return acc;
    }, {});
    for (const code of Object.keys(countedByCurrency)) {
      if (differenceByCurrency[code] === undefined) {
        differenceByCurrency[code] = round2(countedByCurrency[code]);
      }
    }
    const hasDiscrepancy = Object.values(differenceByCurrency).some(
      (value) => Math.abs(value) > tolerance,
    );
    const note = input.justificationNote?.trim();
    if (hasDiscrepancy && !note) {
      throw new BadRequestException(
        'La justificación es obligatoria cuando la diferencia supera la tolerancia',
      );
    }

    const baseCurrency = await this.getBaseCurrency(session.tenantId);
    const rates: CurrencyMap = {};
    for (const code of new Set([...Object.keys(expectedByCurrency), ...Object.keys(countedByCurrency)])) {
      rates[code] = await this.rateToBase(session.tenantId, code, baseCurrency);
    }
    const expectedBase = round2(
      Object.entries(expectedByCurrency).reduce((sum, [code, amount]) => sum + amount * rates[code], 0),
    );
    const countedBase = round2(
      Object.entries(countedByCurrency).reduce((sum, [code, amount]) => sum + amount * rates[code], 0),
    );
    const closingDenominations = await this.prisma.cashDenominationCount.findMany({
      where: { sessionId: session.id, countType: 'CLOSING' },
    });

    const closed = await this.prisma.posSession.update({
      where: { id: session.id },
      data: {
        status: toStoredSessionStatus(CASH_SESSION_STATUS.CLOSED),
        closedAt: new Date(),
        closingBalance: countedBase,
        closingDifference: round2(countedBase - expectedBase),
        closingNote: note,
        justificationNote: note,
        closingByCurrency: countedByCurrency,
        closingDenominations: closingDenominations.reduce<Record<string, Record<string, number>>>(
          (acc, row) => {
            acc[row.currency] ??= {};
            acc[row.currency][String(row.denomValue)] = row.quantity;
            return acc;
          },
          {},
        ),
        expectedByCurrency,
        countedByCurrency,
        differenceByCurrency,
        requiresApproval: hasDiscrepancy,
        hasDiscrepancy,
      },
    });

    return {
      ...closed,
      status: fromStoredSessionStatus(closed.status),
      expectedByCurrency,
      countedByCurrency,
      differenceByCurrency,
      tolerance,
      requiresApproval: hasDiscrepancy,
    };
  }

  async getRegisterId(tenantId: string, sessionId: string): Promise<string> {
    const session = await this.prisma.posSession.findFirst({
      where: { id: sessionId, tenantId },
      select: { cashRegisterId: true },
    });
    if (!session) throw new NotFoundException('Session not found');
    return session.cashRegisterId;
  }

  async getSummary(tenantId: string, sessionId: string) {
    const session = await this.prisma.posSession.findFirst({
      where: { id: sessionId, tenantId },
      include: {
        register: { include: { branch: true } },
      },
    });
    if (!session) throw new NotFoundException('Session not found');

    const expectedByCurrency = await this.computeExpected(session);
    const revealExpected = session.status !== 'open' || !session.blindClose || !!session.countsSubmittedAt;
    const countedByCurrency =
      (session.countedByCurrency as CurrencyMap | null) ?? (await this.computeCounted(session.id, tenantId));
    const differenceByCurrency =
      (session.differenceByCurrency as CurrencyMap | null) ??
      (revealExpected
        ? Object.keys(expectedByCurrency).reduce<CurrencyMap>((acc, code) => {
            acc[code] = round2((countedByCurrency[code] ?? 0) - expectedByCurrency[code]);
            return acc;
          }, {})
        : {});

    const digital = await this.digitalSummary(tenantId, sessionId);
    const user = await this.prisma.user?.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, email: true },
    });
    const openingByCurrency = (session.openingByCurrency as CurrencyMap | null) ?? {};
    const movementsNetByCurrency = revealExpected
      ? Object.keys(expectedByCurrency).reduce<CurrencyMap>((acc, code) => {
          acc[code] = round2(expectedByCurrency[code] - (openingByCurrency[code] ?? 0));
          return acc;
        }, {})
      : {};
    const counts = await this.prisma.cashDenominationCount.findMany({
      where: { sessionId },
      orderBy: [{ currency: 'asc' }, { denomValue: 'desc' }],
    });

    return {
      id: session.id,
      status: fromStoredSessionStatus(session.status),
      tenantId: session.tenantId,
      cashRegisterId: session.cashRegisterId,
      register: session.register,
      userId: session.userId,
      user: user ?? null,
      openedAt: session.openedAt,
      closedAt: session.closedAt,
      openingBalance: session.openingBalance,
      openingByCurrency,
      movementsNetByCurrency,
      blindClose: session.blindClose,
      countsSubmittedAt: session.countsSubmittedAt,
      hasDiscrepancy: session.hasDiscrepancy,
      requiresApproval: session.requiresApproval,
      justificationNote: session.justificationNote,
      closingNote: session.closingNote,
      counts,
      cashByCurrency: {
        expected: revealExpected ? expectedByCurrency : {},
        counted: countedByCurrency,
        difference: differenceByCurrency,
      },
      digital,
    };
  }

  private async computeExpected(session: {
    id: string;
    tenantId: string;
    cashRegisterId: string;
    openedAt: Date;
    openingByCurrency: unknown;
  }): Promise<CurrencyMap> {
    const opening = (session.openingByCurrency as CurrencyMap | null) ?? {};
    const openingCounts = Object.keys(opening).length === 0
      ? await this.prisma.cashDenominationCount.findMany({
        where: { sessionId: session.id, countType: 'OPENING' },
      })
      : [];
    const movements = await this.prisma.cashMovement.findMany({
      where: {
        registerId: session.cashRegisterId,
        OR: [
          { sessionId: session.id },
          { sessionId: null, createdAt: { gte: session.openedAt } },
        ],
      },
    });
    return computeExpectedByCurrency(opening, openingCounts, movements);
  }

  private async computeCounted(
    sessionId: string,
    tenantId: string,
    fallback?: CurrencyMap,
  ): Promise<CurrencyMap> {
    const counts = await this.prisma.cashDenominationCount.findMany({
      where: { sessionId, tenantId, countType: 'CLOSING' },
    });
    if (counts.length === 0) return fallback ?? {};
    return counts.reduce<CurrencyMap>((acc, count) => {
      const code = normalizeCurrency(count.currency);
      acc[code] = round2((acc[code] ?? 0) + count.subtotal);
      return acc;
    }, {});
  }

  private async digitalSummary(tenantId: string, sessionId: string) {
    const lines = await this.prisma.paymentLine.findMany({
      where: { tenantId, cashSessionId: sessionId },
      orderBy: { createdAt: 'asc' },
    });
    const bankIds = lines
      .filter((line) => line.destinationType === 'BANK_ACCOUNT' && line.destinationId)
      .map((line) => line.destinationId as string);
    const walletIds = lines
      .filter((line) => line.destinationType === 'WALLET' && line.destinationId)
      .map((line) => line.destinationId as string);
    const [banks, wallets] = await Promise.all([
      bankIds.length
        ? this.prisma.bankAccount.findMany({ where: { id: { in: bankIds } } })
        : Promise.resolve([]),
      walletIds.length
        ? this.prisma.wallet.findMany({ where: { id: { in: walletIds } } })
        : Promise.resolve([]),
    ]);
    const bankNames = new Map(banks.map((bank) => [bank.id, bank.name]));
    const walletNames = new Map(wallets.map((wallet) => [wallet.id, wallet.name]));

    return lines
      .filter((line) => line.destinationType !== 'CASH_DRAWER')
      .map((line) => {
        const isRefund = line.lineType === 'CHANGE' || line.lineType === 'REFUND';
        const destinationName =
          line.destinationType === 'BANK_ACCOUNT'
            ? bankNames.get(line.destinationId ?? '') ?? 'Cuenta bancaria'
            : line.destinationType === 'WALLET'
              ? walletNames.get(line.destinationId ?? '') ?? 'Billetera'
              : line.destinationType;
        return {
          id: line.id,
          documentType: line.documentType,
          documentId: line.documentId,
          method: line.method,
          destinationType: line.destinationType,
          destinationId: line.destinationId,
          destinationName,
          currency: line.currency,
          received: isRefund ? 0 : round2(line.amount),
          paid: isRefund ? round2(line.amount) : 0,
          paymentReference: line.paymentReference,
          createdAt: line.createdAt,
        };
      });
  }

  private async openingBalancesFromDenominations(
    tenantId: string,
    denominations: unknown,
  ): Promise<Array<{ currency: string; amount: number }>> {
    if (!denominations || typeof denominations !== 'object') return [];
    const catalog = await this.prisma.cashDenomination.findMany({ where: { tenantId, isActive: true } });
    const result: Array<{ currency: string; amount: number }> = [];
    for (const [rawCurrency, values] of Object.entries(denominations as Record<string, unknown>)) {
      if (!values || typeof values !== 'object') continue;
      let total = 0;
      for (const [rawDenomination, rawQuantity] of Object.entries(values as Record<string, unknown>)) {
        const denomination = Number(rawDenomination);
        const quantity = Number(rawQuantity);
        if (!Number.isFinite(denomination) || !Number.isFinite(quantity)) continue;
        if (
          catalog.some(
            (entry) =>
              entry.currency === normalizeCurrency(rawCurrency) &&
              Math.abs(entry.denomValue - denomination) < 1e-6,
          )
        ) {
          total += denomination * quantity;
        }
      }
      result.push({ currency: normalizeCurrency(rawCurrency), amount: round2(total) });
    }
    return result;
  }

  private async getTolerance(tenantId: string, fallback: number): Promise<number> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    const settings = (tenant?.settings ?? {}) as Record<string, any>;
    const configured = settings.cash?.closeTolerance ?? settings.closeTolerance;
    const value = Number(configured ?? fallback);
    return Number.isFinite(value) && value >= 0 ? value : 0.01;
  }

  private async getBaseCurrency(tenantId: string): Promise<string> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    return normalizeCurrency(tenant?.baseCurrency);
  }

  private async rateToBase(tenantId: string, currency: string, baseCurrency: string): Promise<number> {
    const code = normalizeCurrency(currency);
    if (code === baseCurrency) return 1;
    const [direct, inverse] = await Promise.all([
      this.prisma.currencyRate.findFirst({
        where: { tenantId, fromCurrency: code, toCurrency: baseCurrency },
        orderBy: { date: 'desc' },
      }),
      this.prisma.currencyRate.findFirst({
        where: { tenantId, fromCurrency: baseCurrency, toCurrency: code },
        orderBy: { date: 'desc' },
      }),
    ]);
    return resolveRateFromRows(code, baseCurrency, [direct, inverse]);
  }

  private isUniqueViolation(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
  }
}
