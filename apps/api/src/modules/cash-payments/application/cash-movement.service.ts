import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { OperationIdempotencyService } from '@/common/idempotency/operation-idempotency.service';
import { normalizeCurrency, LEGACY_VES_CODES } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { CashPaymentsRepository } from '../domain/cash-payments.repository.interface';

export interface PurchaseInvoicePaymentRate {
  exchangeRate: number;
  destinationAmount: number;
  currencyRateId?: string | null;
  rateReason?: string | null;
  igtfAmount?: number | null;
  igtfBaseAmount?: number | null;
  appliedDocumentAmount?: number | null;
}

@Injectable()
export class CashMovementService {
  constructor(
    @Inject('CashPaymentsRepository') private readonly repo: CashPaymentsRepository,
    private readonly prisma: PrismaService,
    @Optional() private readonly idempotency?: OperationIdempotencyService,
  ) {}

  async registerPayrollOutflow(
    data: {
      tenantId: string;
      cashRegisterId: string;
      payrollPeriodId: string;
      userId: string;
      payments: { currency: string; amount: number }[];
      operationId?: string;
    },
    finalize?: (tx: Prisma.TransactionClient) => Promise<void>,
  ) {
    if (
      data.payments.length === 0 ||
      data.payments.some(
        (payment) =>
          !Number.isFinite(payment.amount) || payment.amount <= 0 || !payment.currency.trim(),
      )
    ) {
      throw new BadRequestException(
        'Payroll payments must contain positive amounts and currencies',
      );
    }

    const payments = Array.from(
      data.payments.reduce((totals, payment) => {
        const currency = normalizeCurrency(payment.currency);
        totals.set(currency, (totals.get(currency) ?? 0) + payment.amount);
        return totals;
      }, new Map<string, number>()),
      ([currency, amount]) => ({
        currency,
        amount: Math.round((amount + Number.EPSILON) * 100) / 100,
      }),
    );
    const idempotencyKeys = payments.map(({ currency }) => `${data.payrollPeriodId}:${currency}`);

    const operationId = data.operationId?.trim();
    const claim =
      operationId && this.idempotency
        ? {
            tenantId: data.tenantId,
            operationType: 'cash.payroll_outflow',
            operationId,
            payloadHash: OperationIdempotencyService.hashPayload({
              tenantId: data.tenantId,
              cashRegisterId: data.cashRegisterId,
              payrollPeriodId: data.payrollPeriodId,
              payments,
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
      const result = await this.prisma.$transaction(
        async (tx) => {
          const existing = await tx.cashMovement.findMany({
            where: { idempotencyKey: { in: idempotencyKeys } },
          });
          if (existing.length > 0) {
            const matches =
              existing.length === payments.length &&
              payments.every((payment) =>
                existing.some(
                  (movement) =>
                    movement.registerId === data.cashRegisterId &&
                    movement.referenceId === data.payrollPeriodId &&
                    movement.currency === payment.currency &&
                    Math.abs(Number(movement.amount) - payment.amount) < 0.005,
                ),
              );
            if (!matches)
              throw new BadRequestException('Payroll payout already exists with different details');
            await finalize?.(tx);
            return existing;
          }

          const register = await tx.cashRegister.findFirst({
            where: { id: data.cashRegisterId, tenantId: data.tenantId, isActive: true },
          });
          if (!register)
            throw new NotFoundException('Active cash register not found for this tenant');

          const session = await tx.posSession.findFirst({
            where: {
              tenantId: data.tenantId,
              cashRegisterId: data.cashRegisterId,
              userId: data.userId,
              status: 'open',
            },
            orderBy: { openedAt: 'desc' },
          });
          if (!session)
            throw new BadRequestException('Open this cash register before paying payroll');

          const tenant = await tx.tenant.findUnique({
            where: { id: data.tenantId },
            select: { baseCurrency: true },
          });
          if (!tenant) throw new NotFoundException('Tenant not found');
          const baseCurrency = normalizeCurrency(tenant.baseCurrency || 'VES');
          const convertedPayments = [];

          for (const payment of payments) {
            let exchangeRate = 1;
            if (payment.currency !== baseCurrency) {
              const direct = await tx.currencyRate.findFirst({
                where: {
                  tenantId: data.tenantId,
                  fromCurrency: {
                    in: payment.currency === 'VES' ? [...LEGACY_VES_CODES] : [payment.currency],
                  },
                  toCurrency: {
                    in: baseCurrency === 'VES' ? [...LEGACY_VES_CODES] : [baseCurrency],
                  },
                },
                orderBy: { date: 'desc' },
              });
              const inverse = direct
                ? null
                : await tx.currencyRate.findFirst({
                    where: {
                      tenantId: data.tenantId,
                      fromCurrency: {
                        in: baseCurrency === 'VES' ? [...LEGACY_VES_CODES] : [baseCurrency],
                      },
                      toCurrency: {
                        in: payment.currency === 'VES' ? [...LEGACY_VES_CODES] : [payment.currency],
                      },
                    },
                    orderBy: { date: 'desc' },
                  });
              if (direct?.rate) exchangeRate = Number(direct.rate);
              else if (inverse?.rate) exchangeRate = 1 / Number(inverse.rate);
              else
                throw new BadRequestException(
                  `No registered exchange rate for ${payment.currency} → ${baseCurrency}`,
                );
            }
            convertedPayments.push({
              ...payment,
              exchangeRate,
              baseAmount: Math.round((payment.amount * exchangeRate + Number.EPSILON) * 100) / 100,
            });
          }

          const totalBaseAmount = convertedPayments.reduce(
            (total, payment) => total + payment.baseAmount,
            0,
          );
          if (Number(register.balance) < totalBaseAmount)
            throw new BadRequestException('Insufficient cash register balance');
          const debited = await tx.cashRegister.updateMany({
            where: {
              id: register.id,
              tenantId: data.tenantId,
              isActive: true,
              balance: { gte: totalBaseAmount },
            },
            data: { balance: { decrement: totalBaseAmount } },
          });
          if (debited.count !== 1)
            throw new BadRequestException('Insufficient cash register balance');

          const movements = [];
          for (const payment of convertedPayments) {
            movements.push(
              await tx.cashMovement.create({
                data: {
                  registerId: register.id,
                  type: 'out',
                  amount: payment.amount,
                  currency: payment.currency,
                  exchangeRate: payment.exchangeRate,
                  baseAmount: payment.baseAmount,
                  paymentMethod: 'cash',
                  sessionId: session.id,
                  referenceType: 'payroll-period',
                  referenceId: data.payrollPeriodId,
                  idempotencyKey: `${data.payrollPeriodId}:${payment.currency}`,
                  category: 'payroll',
                  description: `Payroll payout ${data.payrollPeriodId}`,
                  userId: data.userId,
                },
              }),
            );
          }
          await finalize?.(tx);
          return movements;
        },
        { isolationLevel: 'Serializable' },
      );
      if (claim) await this.idempotency!.complete(claim, JSON.stringify(result));
      return result;
    } catch (error) {
      if (claim) await this.idempotency!.release(claim);
      throw error;
    }
  }

  async registerPurchaseInvoiceOutflow(
    data: {
      tenantId: string;
      cashRegisterId: string;
      cashSessionId?: string;
      invoiceId: string;
      userId: string;
      currency: string;
      amount: number;
      paymentReference: string;
      paymentMethod: string;
      resolvedRate?: PurchaseInvoicePaymentRate;
      operationId?: string;
    },
    finalize?: (tx: Prisma.TransactionClient) => Promise<void>,
  ) {
    if (
      !Number.isFinite(data.amount) ||
      data.amount <= 0 ||
      !data.currency.trim() ||
      !data.paymentReference.trim() ||
      !data.paymentMethod.trim()
    ) {
      throw new BadRequestException(
        'Purchase invoice payments require an amount, currency, reference and payment method',
      );
    }

    const currency = normalizeCurrency(data.currency);
    const amount = Math.round((data.amount + Number.EPSILON) * 100) / 100;
    const idempotencyKey = `purchase-invoice-payment:${data.invoiceId}:${data.paymentReference}`;

    const operationId = data.operationId?.trim();
    const claim =
      operationId && this.idempotency
        ? {
            tenantId: data.tenantId,
            operationType: 'cash.purchase_invoice_outflow',
            operationId,
            payloadHash: OperationIdempotencyService.hashPayload({
              tenantId: data.tenantId,
              cashRegisterId: data.cashRegisterId,
              cashSessionId: data.cashSessionId ?? null,
              invoiceId: data.invoiceId,
              currency,
              amount,
              paymentReference: data.paymentReference,
              paymentMethod: data.paymentMethod,
              exchangeRate: data.resolvedRate?.exchangeRate ?? null,
              destinationAmount: data.resolvedRate?.destinationAmount ?? null,
              currencyRateId: data.resolvedRate?.currencyRateId ?? null,
              rateReason: data.resolvedRate?.rateReason ?? null,
              igtfAmount: data.resolvedRate?.igtfAmount ?? null,
              igtfBaseAmount: data.resolvedRate?.igtfBaseAmount ?? null,
              appliedDocumentAmount: data.resolvedRate?.appliedDocumentAmount ?? null,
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
      const result = await this.prisma.$transaction(
        async (tx) => {
          const existing = await tx.cashMovement.findUnique({ where: { idempotencyKey } });
          if (existing) {
            const matches =
              existing.registerId === data.cashRegisterId &&
              existing.referenceId === data.invoiceId &&
              existing.currency === currency &&
              existing.paymentMethod === data.paymentMethod &&
              Math.abs(Number(existing.amount) - amount) < 0.005;
            if (!matches)
              throw new BadRequestException(
                'Purchase invoice payment already exists with different details',
              );
            await finalize?.(tx);
            return [existing];
          }

          const register = await tx.cashRegister.findFirst({
            where: { id: data.cashRegisterId, tenantId: data.tenantId, isActive: true },
          });
          if (!register)
            throw new NotFoundException('Active cash register not found for this tenant');

          const session = data.cashSessionId
            ? await tx.posSession.findFirst({
                where: {
                  id: data.cashSessionId,
                  tenantId: data.tenantId,
                  cashRegisterId: data.cashRegisterId,
                  status: 'open',
                },
              })
            : await tx.posSession.findFirst({
                where: {
                  tenantId: data.tenantId,
                  cashRegisterId: data.cashRegisterId,
                  userId: data.userId,
                  status: 'open',
                },
                orderBy: { openedAt: 'desc' },
              });
          if (!session)
            throw new BadRequestException(
              'Open this cash register before paying a purchase invoice',
            );

          let exchangeRate = 1;
          let baseAmount = amount;
          const resolved = data.resolvedRate;
          if (resolved) {
            exchangeRate = resolved.exchangeRate;
            baseAmount = resolved.destinationAmount;
            if (
              !Number.isFinite(exchangeRate) ||
              exchangeRate <= 0 ||
              !Number.isFinite(baseAmount) ||
              baseAmount <= 0
            ) {
              throw new BadRequestException('Invalid resolved payment rate');
            }
          } else {
            const tenant = await tx.tenant.findUnique({
              where: { id: data.tenantId },
              select: { baseCurrency: true },
            });
            if (!tenant) throw new NotFoundException('Tenant not found');
            const baseCurrency = normalizeCurrency(tenant.baseCurrency || 'VES');
            if (currency !== baseCurrency) {
              const direct = await tx.currencyRate.findFirst({
                where: {
                  tenantId: data.tenantId,
                  fromCurrency: { in: currency === 'VES' ? [...LEGACY_VES_CODES] : [currency] },
                  toCurrency: {
                    in: baseCurrency === 'VES' ? [...LEGACY_VES_CODES] : [baseCurrency],
                  },
                },
                orderBy: { date: 'desc' },
              });
              const inverse = direct
                ? null
                : await tx.currencyRate.findFirst({
                    where: {
                      tenantId: data.tenantId,
                      fromCurrency: {
                        in: baseCurrency === 'VES' ? [...LEGACY_VES_CODES] : [baseCurrency],
                      },
                      toCurrency: { in: currency === 'VES' ? [...LEGACY_VES_CODES] : [currency] },
                    },
                    orderBy: { date: 'desc' },
                  });
              if (direct?.rate) exchangeRate = Number(direct.rate);
              else if (inverse?.rate) exchangeRate = 1 / Number(inverse.rate);
              else
                throw new BadRequestException(
                  `No registered exchange rate for ${currency} → ${baseCurrency}`,
                );
            }
            baseAmount = Math.round((amount * exchangeRate + Number.EPSILON) * 100) / 100;
          }

          const debited = await tx.cashRegister.updateMany({
            where: {
              id: register.id,
              tenantId: data.tenantId,
              isActive: true,
              balance: { gte: baseAmount },
            },
            data: { balance: { decrement: baseAmount } },
          });
          if (debited.count !== 1)
            throw new BadRequestException('Insufficient cash register balance');

          await tx.cashRegisterBalance.upsert({
            where: {
              registerId_currency: { registerId: register.id, currency },
            },
            create: {
              tenantId: data.tenantId,
              registerId: register.id,
              currency,
              balance: 0,
            },
            update: {},
          });
          const debitedCurrency = await tx.cashRegisterBalance.updateMany({
            where: {
              registerId: register.id,
              currency,
              balance: { gte: amount },
            },
            data: { balance: { decrement: amount } },
          });
          if (debitedCurrency.count !== 1) {
            throw new BadRequestException(`Insufficient ${currency} cash register balance`);
          }

          const movement = await tx.cashMovement.create({
            data: {
              registerId: register.id,
              type: 'out',
              amount,
              currency,
              exchangeRate,
              baseAmount,
              currencyRateId: resolved?.currencyRateId ?? null,
              rateReason: resolved?.rateReason ?? null,
              appliedDocumentAmount: resolved?.appliedDocumentAmount ?? null,
              igtfAmount: resolved?.igtfAmount ?? null,
              igtfBaseAmount: resolved?.igtfBaseAmount ?? null,
              paymentMethod: data.paymentMethod,
              sessionId: session.id,
              referenceType: 'purchase-invoice',
              referenceId: data.invoiceId,
              idempotencyKey,
              category: 'purchase-invoice',
              description: `Purchase invoice payment ${data.paymentReference}`,
              userId: data.userId,
            },
          });
          await finalize?.(tx);
          return [movement];
        },
        { isolationLevel: 'Serializable' },
      );
      if (claim) await this.idempotency!.complete(claim, JSON.stringify(result));
      return result;
    } catch (error) {
      if (claim) await this.idempotency!.release(claim);
      throw error;
    }
  }

  async registerPurchaseInvoiceBankOutflow(
    data: {
      tenantId: string;
      bankAccountId: string;
      invoiceId: string;
      userId: string;
      currency: string;
      amount: number;
      paymentReference: string;
      paymentMethod: string;
      resolvedRate?: PurchaseInvoicePaymentRate;
      operationId?: string;
    },
    finalize?: (tx: Prisma.TransactionClient) => Promise<void>,
  ) {
    if (
      !Number.isFinite(data.amount) ||
      data.amount <= 0 ||
      !data.currency.trim() ||
      !data.paymentReference.trim() ||
      !data.paymentMethod.trim()
    ) {
      throw new BadRequestException(
        'Purchase invoice bank payments require an amount, currency, reference and payment method',
      );
    }

    const currency = normalizeCurrency(data.currency);
    const amount = Math.round((data.amount + Number.EPSILON) * 100) / 100;
    const idempotencyKey = `purchase-invoice-bank-payment:${data.invoiceId}:${data.bankAccountId}:${data.paymentReference}`;

    const operationId = data.operationId?.trim();
    const claim =
      operationId && this.idempotency
        ? {
            tenantId: data.tenantId,
            operationType: 'bank.purchase_invoice_outflow',
            operationId,
            payloadHash: OperationIdempotencyService.hashPayload({
              tenantId: data.tenantId,
              bankAccountId: data.bankAccountId,
              invoiceId: data.invoiceId,
              currency,
              amount,
              paymentReference: data.paymentReference,
              paymentMethod: data.paymentMethod,
              exchangeRate: data.resolvedRate?.exchangeRate ?? null,
              destinationAmount: data.resolvedRate?.destinationAmount ?? null,
              currencyRateId: data.resolvedRate?.currencyRateId ?? null,
              rateReason: data.resolvedRate?.rateReason ?? null,
              igtfAmount: data.resolvedRate?.igtfAmount ?? null,
              igtfBaseAmount: data.resolvedRate?.igtfBaseAmount ?? null,
              appliedDocumentAmount: data.resolvedRate?.appliedDocumentAmount ?? null,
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
      const result = await this.prisma.$transaction(
        async (tx) => {
          const existing = await tx.bankMovement.findFirst({ where: { idempotencyKey } });
          if (existing) {
            const matches =
              existing.tenantId === data.tenantId &&
              existing.bankAccountId === data.bankAccountId &&
              existing.referenceId === data.invoiceId &&
              existing.currency === currency &&
              existing.paymentMethod === data.paymentMethod &&
              Math.abs(Number(existing.amount) - amount) < 0.005;
            if (!matches)
              throw new BadRequestException(
                'Purchase invoice bank payment already exists with different details',
              );
            await finalize?.(tx);
            return [existing];
          }

          const account = await tx.bankAccount.findFirst({
            where: { id: data.bankAccountId, tenantId: data.tenantId, isActive: true },
          });
          if (!account)
            throw new NotFoundException('Active bank account not found for this tenant');

          let exchangeRate = 1;
          let accountAmount = amount;
          const resolved = data.resolvedRate;
          if (resolved) {
            exchangeRate = resolved.exchangeRate;
            accountAmount = resolved.destinationAmount;
            if (
              !Number.isFinite(exchangeRate) ||
              exchangeRate <= 0 ||
              !Number.isFinite(accountAmount) ||
              accountAmount <= 0
            ) {
              throw new BadRequestException('Invalid resolved payment rate');
            }
          } else {
            const accountCurrency = normalizeCurrency(account.currency);
            if (currency !== accountCurrency) {
              const direct = await tx.currencyRate.findFirst({
                where: {
                  tenantId: data.tenantId,
                  fromCurrency: { in: currency === 'VES' ? [...LEGACY_VES_CODES] : [currency] },
                  toCurrency: {
                    in: accountCurrency === 'VES' ? [...LEGACY_VES_CODES] : [accountCurrency],
                  },
                },
                orderBy: { date: 'desc' },
              });
              const inverse = direct
                ? null
                : await tx.currencyRate.findFirst({
                    where: {
                      tenantId: data.tenantId,
                      fromCurrency: {
                        in: accountCurrency === 'VES' ? [...LEGACY_VES_CODES] : [accountCurrency],
                      },
                      toCurrency: { in: currency === 'VES' ? [...LEGACY_VES_CODES] : [currency] },
                    },
                    orderBy: { date: 'desc' },
                  });
              if (direct?.rate) exchangeRate = Number(direct.rate);
              else if (inverse?.rate) exchangeRate = 1 / Number(inverse.rate);
              else
                throw new BadRequestException(
                  `No registered exchange rate for ${currency} → ${accountCurrency}`,
                );
            }
            accountAmount = Math.round((amount * exchangeRate + Number.EPSILON) * 100) / 100;
          }

          const debited = await tx.bankAccount.updateMany({
            where: {
              id: account.id,
              tenantId: data.tenantId,
              isActive: true,
              balance: { gte: accountAmount },
            },
            data: { balance: { decrement: accountAmount } },
          });
          if (debited.count !== 1)
            throw new BadRequestException('Insufficient bank account balance');

          const movement = await tx.bankMovement.create({
            data: {
              tenantId: data.tenantId,
              bankAccountId: account.id,
              type: 'out',
              amount,
              currency,
              exchangeRate,
              accountAmount,
              paymentMethod: data.paymentMethod,
              referenceType: 'purchase-invoice',
              referenceId: data.invoiceId,
              idempotencyKey,
              description: `Purchase invoice bank payment ${data.paymentReference}`,
              userId: data.userId,
            },
          });
          await finalize?.(tx);
          return [movement];
        },
        { isolationLevel: 'Serializable' },
      );
      if (claim) await this.idempotency!.complete(claim, JSON.stringify(result));
      return result;
    } catch (error) {
      if (claim) await this.idempotency!.release(claim);
      throw error;
    }
  }

  async registerPayrollBankOutflow(
    data: {
      tenantId: string;
      bankAccountId: string;
      payrollPeriodId: string;
      userId: string;
      payments: { currency: string; amount: number }[];
    },
    finalize?: (tx: Prisma.TransactionClient) => Promise<void>,
  ) {
    if (
      data.payments.length === 0 ||
      data.payments.some(
        (payment) =>
          !Number.isFinite(payment.amount) || payment.amount <= 0 || !payment.currency.trim(),
      )
    ) {
      throw new BadRequestException(
        'Payroll payments must contain positive amounts and currencies',
      );
    }

    const payments = Array.from(
      data.payments.reduce((totals, payment) => {
        const currency = normalizeCurrency(payment.currency);
        totals.set(currency, (totals.get(currency) ?? 0) + payment.amount);
        return totals;
      }, new Map<string, number>()),
      ([currency, amount]) => ({
        currency,
        amount: Math.round((amount + Number.EPSILON) * 100) / 100,
      }),
    );
    const idempotencyKeys = payments.map(
      ({ currency }) => `${data.payrollPeriodId}:${data.bankAccountId}:${currency}`,
    );

    return this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.bankMovement.findMany({
          where: { idempotencyKey: { in: idempotencyKeys } },
        });
        if (existing.length > 0) {
          const matches =
            existing.length === payments.length &&
            payments.every((payment) =>
              existing.some(
                (movement) =>
                  movement.bankAccountId === data.bankAccountId &&
                  movement.referenceId === data.payrollPeriodId &&
                  movement.currency === payment.currency &&
                  Math.abs(Number(movement.amount) - payment.amount) < 0.005,
              ),
            );
          if (!matches)
            throw new BadRequestException(
              'Payroll bank payout already exists with different details',
            );
          await finalize?.(tx);
          return existing;
        }

        const account = await tx.bankAccount.findFirst({
          where: { id: data.bankAccountId, tenantId: data.tenantId, isActive: true },
        });
        if (!account) throw new NotFoundException('Active bank account not found for this tenant');

        const accountCurrency = normalizeCurrency(account.currency);
        const convertedPayments = [];
        for (const payment of payments) {
          let exchangeRate = 1;
          if (payment.currency !== accountCurrency) {
            const direct = await tx.currencyRate.findFirst({
              where: {
                tenantId: data.tenantId,
                fromCurrency: {
                  in: payment.currency === 'VES' ? [...LEGACY_VES_CODES] : [payment.currency],
                },
                toCurrency: {
                  in: accountCurrency === 'VES' ? [...LEGACY_VES_CODES] : [accountCurrency],
                },
              },
              orderBy: { date: 'desc' },
            });
            const inverse = direct
              ? null
              : await tx.currencyRate.findFirst({
                  where: {
                    tenantId: data.tenantId,
                    fromCurrency: {
                      in: accountCurrency === 'VES' ? [...LEGACY_VES_CODES] : [accountCurrency],
                    },
                    toCurrency: {
                      in: payment.currency === 'VES' ? [...LEGACY_VES_CODES] : [payment.currency],
                    },
                  },
                  orderBy: { date: 'desc' },
                });
            if (direct?.rate) exchangeRate = Number(direct.rate);
            else if (inverse?.rate) exchangeRate = 1 / Number(inverse.rate);
            else
              throw new BadRequestException(
                `No registered exchange rate for ${payment.currency} → ${accountCurrency}`,
              );
          }
          convertedPayments.push({
            ...payment,
            exchangeRate,
            accountAmount: Math.round((payment.amount * exchangeRate + Number.EPSILON) * 100) / 100,
          });
        }

        const totalAccountAmount = convertedPayments.reduce(
          (total, payment) => total + payment.accountAmount,
          0,
        );
        const debited = await tx.bankAccount.updateMany({
          where: {
            id: account.id,
            tenantId: data.tenantId,
            isActive: true,
            balance: { gte: totalAccountAmount },
          },
          data: { balance: { decrement: totalAccountAmount } },
        });
        if (debited.count !== 1) throw new BadRequestException('Insufficient bank account balance');

        const movements = [];
        for (const payment of convertedPayments) {
          movements.push(
            await tx.bankMovement.create({
              data: {
                tenantId: data.tenantId,
                bankAccountId: account.id,
                type: 'out',
                amount: payment.amount,
                currency: payment.currency,
                exchangeRate: payment.exchangeRate,
                accountAmount: payment.accountAmount,
                referenceType: 'payroll-period',
                referenceId: data.payrollPeriodId,
                idempotencyKey: `${data.payrollPeriodId}:${data.bankAccountId}:${payment.currency}`,
                description: `Payroll payout ${data.payrollPeriodId}`,
                userId: data.userId,
              },
            }),
          );
        }
        await finalize?.(tx);
        return movements;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  async register(data: {
    tenantId: string;
    cashRegisterId: string;
    type: 'in' | 'out';
    amount: number;
    currency?: string;
    exchangeRate?: number;
    rateReason?: string;
    referenceType?: string;
    referenceId?: string;
    description?: string;
    userId: string;
    category?: string;
    receiptName?: string;
  }) {
    if (data.amount <= 0) throw new BadRequestException('Amount must be positive');
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: data.tenantId },
      select: { baseCurrency: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');
    const currency = normalizeCurrency(data.currency ?? 'VES');
    const baseCurrency = normalizeCurrency(tenant.baseCurrency || 'VES');
    let resolvedExchangeRate = 1;
    let registeredRateId: string | null = null;

    if (currency !== baseCurrency) {
      const direct = await this.prisma.currencyRate.findFirst({
        where: {
          tenantId: data.tenantId,
          fromCurrency: { in: currency === 'VES' ? [...LEGACY_VES_CODES] : [currency] },
          toCurrency: { in: baseCurrency === 'VES' ? [...LEGACY_VES_CODES] : [baseCurrency] },
        },
        orderBy: { date: 'desc' },
      });
      const inverse = direct
        ? null
        : await this.prisma.currencyRate.findFirst({
            where: {
              tenantId: data.tenantId,
              fromCurrency: { in: baseCurrency === 'VES' ? [...LEGACY_VES_CODES] : [baseCurrency] },
              toCurrency: { in: currency === 'VES' ? [...LEGACY_VES_CODES] : [currency] },
            },
            orderBy: { date: 'desc' },
          });
      if (direct?.rate) {
        resolvedExchangeRate = Number(direct.rate);
        registeredRateId = direct.id;
      } else if (inverse?.rate) {
        resolvedExchangeRate = 1 / Number(inverse.rate);
        registeredRateId = inverse.id;
      } else
        throw new BadRequestException(
          `No registered exchange rate for ${currency} → ${baseCurrency}`,
        );
    }

    if (
      data.exchangeRate !== undefined &&
      Math.abs(data.exchangeRate - resolvedExchangeRate) > 0.000001 &&
      !data.rateReason?.trim()
    ) {
      throw new BadRequestException(
        'La tasa enviada difiere de la tasa registrada; indique el motivo del ajuste (rateReason)',
      );
    }
    if (data.exchangeRate !== undefined && data.exchangeRate > 0) {
      resolvedExchangeRate = data.exchangeRate;
    }

    const baseAmount = data.amount * resolvedExchangeRate;
    const session = await this.prisma.posSession.findFirst({
      where: {
        tenantId: data.tenantId,
        cashRegisterId: data.cashRegisterId,
        status: 'open',
      },
      orderBy: { openedAt: 'desc' },
    });
    if (!session)
      throw new BadRequestException('The register must be open before recording movements');
    if (session.userId !== data.userId) {
      throw new BadRequestException('Only the user who opened the register can record movements');
    }

    if (data.type === 'out') {
      const register = await this.repo.findRegisterById(data.cashRegisterId, data.tenantId);
      if (!register) throw new NotFoundException('Cash register not found');
      if (register.balance < baseAmount) throw new BadRequestException('Insufficient balance');
    }

    const delta = data.type === 'in' ? baseAmount : -baseAmount;
    await this.repo.updateRegisterBalance(data.cashRegisterId, data.tenantId, delta);
    return this.repo.createMovement({
      ...data,
      paymentMethod: 'cash',
      sessionId: session?.id,
      currency: normalizeCurrency(data.currency),
      exchangeRate: resolvedExchangeRate,
      baseAmount,
      currencyRateId: registeredRateId,
      rateReason: data.rateReason,
      appliedDocumentAmount: data.amount,
    });
  }

  async getMovements(cashRegisterId: string, tenantId: string) {
    const register = await this.repo.findRegisterById(cashRegisterId, tenantId);
    if (!register) throw new NotFoundException('Cash register not found');
    return this.repo.findMovements(cashRegisterId, tenantId);
  }
}
