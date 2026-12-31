import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { buildZReportNumber, type CashReportType } from '../domain/cash-report.entity';
import {
  CASH_SESSION_STATUS,
  fromStoredSessionStatus,
  toStoredSessionStatus,
} from '../domain/cash-session.entity';
import { CashBalanceService } from './cash-balance.service';
import { computeExpectedByCurrency, resolveRateFromRows, type CurrencyMap } from './cash-expected';

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const asReportSession = <T extends { closeTolerance: unknown }>(
  session: T,
): Omit<T, 'closeTolerance'> & { closeTolerance: number } => ({
  ...session,
  closeTolerance: Number(session.closeTolerance),
});

interface SessionReportSource {
  id: string;
  tenantId: string;
  cashRegisterId: string;
  userId: string;
  openedAt: Date;
  openingByCurrency: unknown;
  blindClose: boolean;
  countsSubmittedAt: Date | null;
  closeTolerance: number;
}

interface CashReportSnapshotData {
  expectedByCurrency: CurrencyMap;
  countedByCurrency: CurrencyMap;
  differenceByCurrency: CurrencyMap;
  tolerance: number;
  baseCurrency: string;
  rates: CurrencyMap;
  expectedBase: number;
  countedBase: number;
  differenceBase: number;
  hasDiscrepancy: boolean;
  movementsNetByCurrency: CurrencyMap;
  user: { id: string; name: string; email: string } | null;
  digital: Array<Record<string, unknown>>;
  closingDenominations: Record<string, Record<string, number>>;
  counts: Array<{
    currency: string;
    denomValue: number;
    quantity: number;
    subtotal: number;
    countType: string;
  }>;
}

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
    if (openForRegister)
      throw new BadRequestException('A session is already open for this register');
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
    userId?: string;
    justificationNote?: string;
    countedBalances?: CurrencyMap;
  }) {
    const session = await this.prisma.posSession.findFirst({
      where: { id: input.sessionId, tenantId: input.tenantId },
      include: { register: true },
    });
    if (!session) throw new NotFoundException('Session not found');
    if (session.status !== 'open') throw new BadRequestException('Session is not open');

    const data = await this.computeReportData(asReportSession(session), {
      countedFallback: input.countedBalances,
    });
    if (session.blindClose && !session.countsSubmittedAt) {
      throw new BadRequestException('Debe registrar el conteo físico antes de cerrar el turno');
    }
    if (Object.keys(data.countedByCurrency).length === 0) {
      throw new BadRequestException('El conteo físico por denominación es obligatorio');
    }

    const note = input.justificationNote?.trim();
    if (data.hasDiscrepancy && !note) {
      throw new BadRequestException(
        'La justificación es obligatoria cuando la diferencia supera la tolerancia',
      );
    }

    const closedAt = new Date();
    const closed = await this.prisma.$transaction(async (tx) => {
      const scopeKey = `CASH_Z:${session.cashRegisterId}`;
      const reserved = await tx.documentSequence.upsert({
        where: { tenantId_scopeKey: { tenantId: session.tenantId, scopeKey } },
        update: { nextValue: { increment: 1 } },
        create: { tenantId: session.tenantId, scopeKey, nextValue: 2 },
      });
      const sequence = Math.max(1, Number(reserved.nextValue) - 1);
      const number = buildZReportNumber({
        registerCode: session.register?.code,
        date: closedAt,
        sequence,
      });

      const updated = await tx.posSession.update({
        where: { id: session.id },
        data: {
          status: toStoredSessionStatus(CASH_SESSION_STATUS.CLOSED),
          closedAt,
          closingBalance: data.countedBase,
          closingDifference: data.differenceBase,
          closingNote: note,
          justificationNote: note,
          closingByCurrency: data.countedByCurrency,
          closingDenominations: data.closingDenominations,
          expectedByCurrency: data.expectedByCurrency,
          countedByCurrency: data.countedByCurrency,
          differenceByCurrency: data.differenceByCurrency,
          requiresApproval: data.hasDiscrepancy,
          hasDiscrepancy: data.hasDiscrepancy,
        },
      });

      const snapshot = this.buildReportSnapshot({
        type: 'Z',
        number,
        sequence,
        session: asReportSession(session),
        register: session.register,
        data,
        revealExpected: true,
        generatedAt: closedAt,
        closedAt,
        justificationNote: note ?? null,
        closingNote: note ?? null,
      });
      const zReport = await tx.cashSessionReport.create({
        data: {
          tenantId: session.tenantId,
          sessionId: session.id,
          cashRegisterId: session.cashRegisterId,
          type: 'Z',
          number,
          sequence,
          baseCurrency: data.baseCurrency,
          expectedBase: data.expectedBase,
          countedBase: data.countedBase,
          differenceBase: data.differenceBase,
          hasDiscrepancy: data.hasDiscrepancy,
          requiresApproval: data.hasDiscrepancy,
          snapshot: snapshot as Prisma.InputJsonValue,
          createdById: input.userId ?? null,
        },
      });

      return { updated, zReport };
    });

    return {
      ...closed.updated,
      status: fromStoredSessionStatus(closed.updated.status),
      expectedByCurrency: data.expectedByCurrency,
      countedByCurrency: data.countedByCurrency,
      differenceByCurrency: data.differenceByCurrency,
      tolerance: data.tolerance,
      requiresApproval: data.hasDiscrepancy,
      zReport: closed.zReport,
    };
  }

  async generateX(input: { tenantId: string; sessionId: string; userId?: string }) {
    const session = await this.prisma.posSession.findFirst({
      where: { id: input.sessionId, tenantId: input.tenantId },
      include: { register: true },
    });
    if (!session) throw new NotFoundException('Session not found');
    if (session.status !== 'open') throw new BadRequestException('Session is not open');

    const generatedAt = new Date();
    const data = await this.computeReportData(asReportSession(session));
    const revealExpected = !session.blindClose || !!session.countsSubmittedAt;
    const snapshot = this.buildReportSnapshot({
      type: 'X',
      number: null,
      sequence: null,
      session: asReportSession(session),
      register: session.register,
      data,
      revealExpected,
      generatedAt,
      closedAt: null,
      justificationNote: null,
      closingNote: null,
    });

    return this.prisma.cashSessionReport.create({
      data: {
        tenantId: session.tenantId,
        sessionId: session.id,
        cashRegisterId: session.cashRegisterId,
        type: 'X',
        number: null,
        sequence: null,
        baseCurrency: data.baseCurrency,
        expectedBase: revealExpected ? data.expectedBase : 0,
        countedBase: data.countedBase,
        differenceBase: revealExpected ? data.differenceBase : 0,
        hasDiscrepancy: data.hasDiscrepancy,
        requiresApproval: data.hasDiscrepancy,
        snapshot: snapshot as Prisma.InputJsonValue,
        createdById: input.userId ?? null,
      },
    });
  }

  async listReports(tenantId: string, sessionId: string) {
    const session = await this.prisma.posSession.findFirst({
      where: { id: sessionId, tenantId },
      select: { id: true },
    });
    if (!session) throw new NotFoundException('Session not found');
    return this.prisma.cashSessionReport.findMany({
      where: { tenantId, sessionId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getReport(tenantId: string, reportId: string) {
    const report = await this.prisma.cashSessionReport.findFirst({
      where: { id: reportId, tenantId },
    });
    if (!report) throw new NotFoundException('Cash report not found');
    return report;
  }

  async exportReportCsv(tenantId: string, reportId: string) {
    const report = await this.getReport(tenantId, reportId);
    const snapshot = (report.snapshot ?? {}) as Record<string, any>;
    const rows: string[][] = [
      ['Reporte', report.type],
      ['Numero', report.number ?? ''],
      ['Caja', String(snapshot.register?.name ?? snapshot.register?.id ?? '')],
      ['Cajero', String(snapshot.user?.name ?? '')],
      ['Apertura', String(snapshot.openedAt ?? '')],
      ['Cierre', String(snapshot.closedAt ?? '')],
      ['Moneda base', report.baseCurrency],
      [],
      ['Concepto', 'Moneda', 'Monto'],
    ];

    const expected = (snapshot.expectedByCurrency ?? {}) as CurrencyMap;
    const counted = (snapshot.countedByCurrency ?? {}) as CurrencyMap;
    const difference = (snapshot.differenceByCurrency ?? {}) as CurrencyMap;
    for (const currency of Object.keys(expected)) {
      rows.push(['Esperado', currency, String(expected[currency])]);
    }
    for (const currency of Object.keys(counted)) {
      rows.push(['Contado', currency, String(counted[currency])]);
    }
    for (const currency of Object.keys(difference)) {
      rows.push(['Diferencia', currency, String(difference[currency])]);
    }
    for (const line of (snapshot.digital ?? []) as Array<Record<string, any>>) {
      const amount = Number(line.received ?? 0) - Number(line.paid ?? 0);
      rows.push([
        `${line.method ?? 'Digital'} · ${line.destinationName ?? ''}`,
        String(line.currency ?? ''),
        String(round2(amount)),
      ]);
    }

    const escape = (value: string) =>
      /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
    const content = rows.map((row) => row.map(escape).join(',')).join('\n');
    return {
      filename: `${report.number ?? `${report.type}-${report.id}`}.csv`,
      content,
    };
  }

  private async computeReportData(
    session: SessionReportSource,
    options: { countedFallback?: CurrencyMap } = {},
  ): Promise<CashReportSnapshotData> {
    const expectedByCurrency = await this.computeExpected(session);
    const countedByCurrency = await this.computeCounted(
      session.id,
      session.tenantId,
      options.countedFallback,
    );
    const tolerance = await this.getTolerance(session.tenantId, session.closeTolerance);
    const differenceByCurrency = Object.keys(expectedByCurrency).reduce<CurrencyMap>(
      (acc, code) => {
        acc[code] = round2((countedByCurrency[code] ?? 0) - expectedByCurrency[code]);
        return acc;
      },
      {},
    );
    for (const code of Object.keys(countedByCurrency)) {
      if (differenceByCurrency[code] === undefined) {
        differenceByCurrency[code] = round2(countedByCurrency[code]);
      }
    }
    const hasDiscrepancy = Object.values(differenceByCurrency).some(
      (value) => Math.abs(value) > tolerance,
    );

    const baseCurrency = await this.getBaseCurrency(session.tenantId);
    const rates: CurrencyMap = {};
    for (const code of new Set([
      ...Object.keys(expectedByCurrency),
      ...Object.keys(countedByCurrency),
    ])) {
      rates[code] = await this.rateToBase(session.tenantId, code, baseCurrency);
    }
    const expectedBase = round2(
      Object.entries(expectedByCurrency).reduce(
        (sum, [code, amount]) => sum + amount * rates[code],
        0,
      ),
    );
    const countedBase = round2(
      Object.entries(countedByCurrency).reduce(
        (sum, [code, amount]) => sum + amount * rates[code],
        0,
      ),
    );

    const openingByCurrency = (session.openingByCurrency as CurrencyMap | null) ?? {};
    const movementsNetByCurrency = Object.keys(expectedByCurrency).reduce<CurrencyMap>(
      (acc, code) => {
        acc[code] = round2(expectedByCurrency[code] - (openingByCurrency[code] ?? 0));
        return acc;
      },
      {},
    );

    const user = await this.prisma.user?.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, email: true },
    });
    const digital = await this.digitalSummary(session.tenantId, session.id);
    const counts = await this.prisma.cashDenominationCount.findMany({
      where: { sessionId: session.id },
      orderBy: [{ currency: 'asc' }, { denomValue: 'desc' }],
    });
    const closingDenominations = counts.reduce<Record<string, Record<string, number>>>(
      (acc, row) => {
        if (row.countType !== 'CLOSING') return acc;
        acc[row.currency] ??= {};
        acc[row.currency][String(row.denomValue)] = row.quantity;
        return acc;
      },
      {},
    );

    return {
      expectedByCurrency,
      countedByCurrency,
      differenceByCurrency,
      tolerance,
      baseCurrency,
      rates,
      expectedBase,
      countedBase,
      differenceBase: round2(countedBase - expectedBase),
      hasDiscrepancy,
      movementsNetByCurrency,
      user: user ?? null,
      digital: digital as Array<Record<string, unknown>>,
      closingDenominations,
      counts: counts.map((row) => ({
        currency: row.currency,
        denomValue: Number(row.denomValue),
        quantity: row.quantity,
        subtotal: Number(row.subtotal),
        countType: row.countType,
      })),
    };
  }

  private buildReportSnapshot(input: {
    type: CashReportType;
    number: string | null;
    sequence: number | null;
    session: SessionReportSource;
    register: { id: string; name?: string; code?: string } | null;
    data: CashReportSnapshotData;
    revealExpected: boolean;
    generatedAt: Date;
    closedAt: Date | null;
    justificationNote: string | null;
    closingNote: string | null;
  }): Record<string, unknown> {
    const { data, revealExpected } = input;
    return {
      type: input.type,
      number: input.number,
      sequence: input.sequence,
      sessionId: input.session.id,
      cashRegisterId: input.session.cashRegisterId,
      register: input.register
        ? { id: input.register.id, name: input.register.name, code: input.register.code }
        : { id: input.session.cashRegisterId },
      user: data.user,
      openedAt: input.session.openedAt.toISOString(),
      closedAt: input.closedAt ? input.closedAt.toISOString() : null,
      generatedAt: input.generatedAt.toISOString(),
      blindClose: input.session.blindClose,
      expectedRevealed: revealExpected,
      openingByCurrency: (input.session.openingByCurrency as CurrencyMap | null) ?? {},
      movementsNetByCurrency: revealExpected ? data.movementsNetByCurrency : {},
      expectedByCurrency: revealExpected ? data.expectedByCurrency : {},
      countedByCurrency: data.countedByCurrency,
      differenceByCurrency: revealExpected ? data.differenceByCurrency : {},
      tolerance: data.tolerance,
      baseCurrency: data.baseCurrency,
      rates: data.rates,
      expectedBase: revealExpected ? data.expectedBase : 0,
      countedBase: data.countedBase,
      differenceBase: revealExpected ? data.differenceBase : 0,
      hasDiscrepancy: data.hasDiscrepancy,
      requiresApproval: data.hasDiscrepancy,
      justificationNote: input.justificationNote,
      closingNote: input.closingNote,
      closingDenominations: data.closingDenominations,
      counts: data.counts,
      digital: data.digital,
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
    const revealExpected =
      session.status !== 'open' || !session.blindClose || !!session.countsSubmittedAt;
    const countedByCurrency =
      (session.countedByCurrency as CurrencyMap | null) ??
      (await this.computeCounted(session.id, tenantId));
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
    const openingCountRows =
      Object.keys(opening).length === 0
        ? await this.prisma.cashDenominationCount.findMany({
            where: { sessionId: session.id, countType: 'OPENING' },
          })
        : [];
    const openingCounts = openingCountRows.map((row) => ({
      ...row,
      denomValue: Number(row.denomValue),
      subtotal: Number(row.subtotal),
    }));
    const movementRows = await this.prisma.cashMovement.findMany({
      where: {
        registerId: session.cashRegisterId,
        OR: [{ sessionId: session.id }, { sessionId: null, createdAt: { gte: session.openedAt } }],
      },
    });
    const movements = movementRows.map((movement) => ({
      ...movement,
      amount: Number(movement.amount),
      baseAmount: Number(movement.baseAmount ?? movement.amount),
    }));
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
      acc[code] = round2((acc[code] ?? 0) + Number(count.subtotal));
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
            ? (bankNames.get(line.destinationId ?? '') ?? 'Cuenta bancaria')
            : line.destinationType === 'WALLET'
              ? (walletNames.get(line.destinationId ?? '') ?? 'Billetera')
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
          received: isRefund ? 0 : round2(Number(line.amount)),
          paid: isRefund ? round2(Number(line.amount)) : 0,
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
    const catalog = await this.prisma.cashDenomination.findMany({
      where: { tenantId, isActive: true },
    });
    const result: Array<{ currency: string; amount: number }> = [];
    for (const [rawCurrency, values] of Object.entries(denominations as Record<string, unknown>)) {
      if (!values || typeof values !== 'object') continue;
      let total = 0;
      for (const [rawDenomination, rawQuantity] of Object.entries(
        values as Record<string, unknown>,
      )) {
        const denomination = Number(rawDenomination);
        const quantity = Number(rawQuantity);
        if (!Number.isFinite(denomination) || !Number.isFinite(quantity)) continue;
        if (
          catalog.some(
            (entry) =>
              entry.currency === normalizeCurrency(rawCurrency) &&
              Math.abs(Number(entry.denomValue) - denomination) < 1e-6,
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

  private async rateToBase(
    tenantId: string,
    currency: string,
    baseCurrency: string,
  ): Promise<number> {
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
    return resolveRateFromRows(code, baseCurrency, [
      direct ? { ...direct, rate: Number(direct.rate) } : null,
      inverse ? { ...inverse, rate: Number(inverse.rate) } : null,
    ]);
  }

  private isUniqueViolation(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
  }
}
