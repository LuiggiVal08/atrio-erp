import { randomUUID } from 'node:crypto';

import { BadRequestException, Injectable, Inject, NotFoundException } from '@nestjs/common';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { CashPaymentsRepository } from '../domain/cash-payments.repository.interface';
import {
  computeExpectedByCurrency,
  convertToBase,
  findCurrenciesWithoutRate,
  resolveRatesToBase,
  type CurrencyMap,
} from './cash-expected';

@Injectable()
export class CashRegisterService {
  constructor(
    @Inject('CashPaymentsRepository') private readonly repo: CashPaymentsRepository,
    private readonly prisma: PrismaService,
  ) {}

  async create(data: {
    tenantId: string;
    name: string;
    location?: string;
    currency?: string;
    branchId?: string;
    code?: string;
  }) {
    let branchId = data.branchId;
    if (branchId) {
      const branch = await this.prisma.branch.findFirst({
        where: { id: branchId, tenantId: data.tenantId },
      });
      if (!branch) throw new BadRequestException('Branch not found for this tenant');
    } else {
      const branch = await this.prisma.branch.findFirst({
        where: { tenantId: data.tenantId },
        orderBy: { createdAt: 'asc' },
      });
      if (!branch) throw new BadRequestException('El tenant no tiene sucursales configuradas');
      branchId = branch.id;
    }
    const code = data.code?.trim() || `CJA-${randomUUID().slice(0, 8).toUpperCase()}`;
    return this.repo.createRegister({
      ...data,
      branchId,
      code,
      currency: normalizeCurrency(data.currency),
    });
  }

  async update(
    id: string,
    tenantId: string,
    data: {
      name?: string;
      location?: string;
      currency?: string;
      branchId?: string;
      code?: string;
      isActive?: boolean;
    },
  ) {
    const existing = await this.prisma.cashRegister.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Cash register not found');

    const branchId = data.branchId ?? existing.branchId;
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, tenantId } });
    if (!branch) throw new BadRequestException('Branch not found for this tenant');

    return this.prisma.cashRegister.update({
      where: { id, tenantId },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.location !== undefined ? { location: data.location.trim() } : {}),
        ...(data.code !== undefined ? { code: data.code.trim() } : {}),
        ...(data.currency !== undefined ? { currency: normalizeCurrency(data.currency) } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        branchId,
      },
    });
  }

  async findAll(tenantId: string) {
    return this.repo.findAllRegisters(tenantId);
  }

  async softDelete(id: string, tenantId: string) {
    return this.repo.softDeleteRegister(id, tenantId);
  }

  async getDetail(id: string, tenantId: string) {
    const register = await this.prisma.cashRegister.findFirst({ where: { id, tenantId } });
    if (!register) throw new NotFoundException('Cash register not found');

    const session = await this.prisma.posSession.findFirst({
      where: { tenantId, cashRegisterId: id, status: 'open' },
      orderBy: { openedAt: 'desc' },
    });
    const previousClosing = session
      ? null
      : await this.prisma.posSession.findFirst({
          where: { tenantId, cashRegisterId: id, status: 'closed' },
          orderBy: { closedAt: 'desc' },
          select: { closedAt: true, closingDenominations: true },
        });
    const user = session
      ? await this.prisma.user.findUnique({
          where: { id: session.userId },
          select: { id: true, name: true, email: true },
        })
      : null;
    const movementRows = await this.prisma.cashMovement.findMany({
      where: {
        registerId: id,
        ...(session
          ? {
              OR: [
                { sessionId: session.id },
                { sessionId: null, createdAt: { gte: session.openedAt } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    const movements = movementRows.map((movement) => ({
      ...movement,
      amount: Number(movement.amount),
      baseAmount: Number(movement.baseAmount ?? movement.amount),
    }));

    let cashPayments = 0;
    let cashOut = 0;
    const paymentTotals = new Map<
      string,
      {
        method: string;
        currency: string;
        amount: number;
        baseAmount: number;
      }
    >();
    const digitalByCurrency = new Map<
      string,
      { currency: string; amount: number; baseAmount: number }
    >();
    const destinationBreakdown = new Map<
      string,
      {
        destinationType: string;
        destinationId: string;
        currency: string;
        amount: number;
        baseAmount: number;
      }
    >();
    const cashTotals = new Map<string, number>();
    const cashPaymentsByCurrency = new Map<string, number>();
    const cashOutByCurrency = new Map<string, number>();
    for (const movement of movements) {
      const method = movement.paymentMethod ?? 'cash';
      const currency = normalizeCurrency(movement.currency);
      const baseAmount = movement.baseAmount ?? movement.amount;
      if (method === 'cash' || movement.destinationType === 'CASH_DRAWER') {
        const cashKey = `${currency}`;
        if (movement.type === 'in') {
          cashPayments += baseAmount;
          cashTotals.set(cashKey, (cashTotals.get(cashKey) ?? 0) + movement.amount);
          cashPaymentsByCurrency.set(
            cashKey,
            (cashPaymentsByCurrency.get(cashKey) ?? 0) + movement.amount,
          );
        } else {
          cashOut += baseAmount;
          cashTotals.set(cashKey, (cashTotals.get(cashKey) ?? 0) - movement.amount);
          cashOutByCurrency.set(cashKey, (cashOutByCurrency.get(cashKey) ?? 0) + movement.amount);
        }
      } else {
        const sign = movement.type === 'in' ? 1 : -1;
        const key = `${method}:${currency}`;
        const total = paymentTotals.get(key) ?? { method, currency, amount: 0, baseAmount: 0 };
        total.amount += sign * movement.amount;
        total.baseAmount += sign * baseAmount;
        paymentTotals.set(key, total);
        const digital = digitalByCurrency.get(currency) ?? { currency, amount: 0, baseAmount: 0 };
        digital.amount += sign * movement.amount;
        digital.baseAmount += sign * baseAmount;
        digitalByCurrency.set(currency, digital);
        const destinationType = movement.destinationType ?? 'UNSPECIFIED';
        const destinationId = movement.destinationId ?? 'none';
        const destinationKey = `${destinationType}:${destinationId}:${currency}`;
        const destination = destinationBreakdown.get(destinationKey) ?? {
          destinationType,
          destinationId,
          currency,
          amount: 0,
          baseAmount: 0,
        };
        destination.amount += sign * movement.amount;
        destination.baseAmount += sign * baseAmount;
        destinationBreakdown.set(destinationKey, destination);
      }
    }

    const openingBalance = Number(session?.openingBalance ?? 0);
    const openingByCurrency = (session?.openingByCurrency as CurrencyMap | null) ?? {};
    if (session && Object.keys(openingByCurrency).length > 0) {
      for (const [code, amount] of Object.entries(openingByCurrency)) {
        const currency = normalizeCurrency(code);
        cashTotals.set(currency, (cashTotals.get(currency) ?? 0) + amount);
      }
    } else {
      if (session && openingBalance > 0) {
        cashTotals.set('VES', (cashTotals.get('VES') ?? 0) + openingBalance);
      }
      if (session?.openingDenominations && typeof session.openingDenominations === 'object') {
        for (const [currency, denominations] of Object.entries(
          session.openingDenominations as Record<string, Record<string, number>>,
        )) {
          if (currency === 'VES' || !denominations || typeof denominations !== 'object') continue;
          const amount = Object.entries(denominations).reduce(
            (sum, [denomination, quantity]) => sum + Number(denomination) * Number(quantity),
            0,
          );
          cashTotals.set(currency, (cashTotals.get(currency) ?? 0) + amount);
        }
      }
    }

    const openingCountRows =
      session && Object.keys(openingByCurrency).length === 0
        ? await this.prisma.cashDenominationCount.findMany({
            where: { sessionId: session.id, countType: 'OPENING' },
          })
        : [];
    const openingCounts = openingCountRows.map((row) => ({
      ...row,
      denomValue: Number(row.denomValue),
      subtotal: Number(row.subtotal),
    }));
    const expectedCashByCurrency = computeExpectedByCurrency(
      openingByCurrency,
      openingCounts,
      movements,
    );
    const [tenant, rateRows] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { baseCurrency: true } }),
      Promise.resolve(this.prisma.currencyRate.findMany({ where: { tenantId } })).then((rows) =>
        (rows ?? []).map((r) => ({
          fromCurrency: r.fromCurrency,
          toCurrency: r.toCurrency,
          rate: Number(r.rate),
        })),
      ),
    ]);
    const baseCurrency = normalizeCurrency(tenant?.baseCurrency || 'VES');
    const currencies = Array.from(
      new Set([
        ...Object.keys(expectedCashByCurrency),
        ...Array.from(digitalByCurrency.keys()).map((code) => normalizeCurrency(code)),
      ]),
    );
    const ratesToBase = resolveRatesToBase(currencies, baseCurrency, rateRows ?? []);
    const unpricedCurrencies = findCurrenciesWithoutRate(currencies, baseCurrency, rateRows ?? []);
    const expectedCashBase = convertToBase(expectedCashByCurrency, ratesToBase);
    const digitalBase = convertToBase(
      Object.fromEntries(
        Array.from(digitalByCurrency.entries()).map(([code, entry]) => [code, entry.amount]),
      ),
      ratesToBase,
    );

    return {
      register: {
        id: register.id,
        name: register.name,
        location: register.location,
        currency: register.currency,
        balance: register.balance,
        isActive: register.isActive,
      },
      session: session
        ? {
            id: session.id,
            status: session.status,
            openedAt: session.openedAt,
            closedAt: session.closedAt,
            openingBalance,
            closingBalance: session.closingBalance,
            openingDenominations: session.openingDenominations,
            user,
          }
        : null,
      previousClosing,
      totals: {
        openingBalance,
        cashPayments,
        cashOut,
        expectedCash: expectedCashBase,
        expectedCashBase,
        expectedCashByCurrency,
        ratesToBase,
        unpricedCurrencies,
        digitalBase,
        currentBalance: register.balance,
        payments: Array.from(paymentTotals.values()),
        digitalByCurrency: Array.from(digitalByCurrency.values()),
        destinationBreakdown: Array.from(destinationBreakdown.values()),
        cashByCurrency: Array.from(cashTotals.entries()).map(([currency, amount]) => ({
          currency,
          amount,
        })),
        cashPaymentsByCurrency: Array.from(cashPaymentsByCurrency.entries()).map(
          ([currency, amount]) => ({ currency, amount }),
        ),
        cashOutByCurrency: Array.from(cashOutByCurrency.entries()).map(([currency, amount]) => ({
          currency,
          amount,
        })),
      },
      movements: movements.map((movement) => ({
        id: movement.id,
        type: movement.type,
        amount: movement.amount,
        currency: normalizeCurrency(movement.currency),
        exchangeRate: movement.exchangeRate ?? 1,
        baseAmount: movement.baseAmount ?? movement.amount,
        paymentMethod: movement.paymentMethod ?? 'cash',
        destinationType: movement.destinationType,
        destinationId: movement.destinationId,
        currencyRateId: movement.currencyRateId,
        rateReason: movement.rateReason,
        appliedDocumentAmount: movement.appliedDocumentAmount,
        igtfAmount: movement.igtfAmount,
        igtfBaseAmount: movement.igtfBaseAmount,
        referenceType: movement.referenceType,
        referenceId: movement.referenceId,
        description: movement.description,
        category: movement.category,
        receiptName: movement.receiptName,
        createdAt: movement.createdAt,
        userId: movement.userId,
      })),
    };
  }
}
