import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { AuditService } from '@/common/audit/audit.service';
import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';
import { CashBalanceService } from '@/modules/cash-payments/application/cash-balance.service';
import { PaymentDestinationService } from '@/modules/cash-payments/application/payment-destination.service';
import { PaymentLineService } from '@/modules/cash-payments/application/payment-line.service';
import { PaymentRateService } from '@/modules/cash-payments/application/payment-rate.service';
import { CurrencyConfigService } from '@/modules/localization/application/currency-config.service';

import { roundMoney, type ServiceBillStatus } from '../domain/service.entity';
import {
  SERVICES_REPOSITORY,
  type ServicesRepository,
} from '../domain/services.repository.interface';

export const SERVICE_PAYMENT_DESTINATIONS = [
  'CASH_DRAWER',
  'BANK_ACCOUNT',
  'WALLET',
  'EXTERNAL',
] as const;
export type ServicePaymentDestination = (typeof SERVICE_PAYMENT_DESTINATIONS)[number];

export interface ServicePaymentInput {
  tenantId: string;
  userId: string;
  billId: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  paymentMethodId?: string | null;
  destinationType: ServicePaymentDestination;
  destinationId?: string | null;
  cashRegisterId?: string | null;
  cashSessionId?: string | null;
  paymentReference?: string | null;
  exchangeRate?: number;
  currencyRateId?: string | null;
  rateReason?: string;
}

interface ResolvedPaymentTarget {
  destinationType: ServicePaymentDestination;
  destinationId: string | null;
  cashRegisterId: string | null;
  sessionId: string | null;
}

@Injectable()
export class ServicePaymentService {
  constructor(
    @Inject(SERVICES_REPOSITORY) private readonly repo: ServicesRepository,
    private readonly prisma: PrismaService,
    private readonly rates: PaymentRateService,
    private readonly destinations: PaymentDestinationService,
    private readonly cashBalances: CashBalanceService,
    private readonly paymentLines: PaymentLineService,
    private readonly currencies: CurrencyConfigService,
    private readonly audit: AuditService,
  ) {}

  async pay(input: ServicePaymentInput) {
    const bill = await this.repo.findBill(input.billId, input.tenantId);
    if (!bill) throw new NotFoundException('Service bill not found');
    if (bill.status === 'PAID') throw new BadRequestException('Service bill is already paid');
    const outstanding = roundMoney(Math.max(0, bill.amount - bill.paidAmount));
    if (outstanding <= 0) throw new BadRequestException('Service bill has no outstanding balance');

    const grossAmount = roundMoney(input.amount);
    if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
      throw new BadRequestException('El monto del pago debe ser mayor a cero');
    }
    const currency = normalizeCurrency(input.currency);
    const target = await this.resolveTarget(input);
    const branchId =
      bill.branchId ??
      (target.cashRegisterId
        ? await this.registerBranch(input.tenantId, target.cashRegisterId)
        : null);
    const effectiveCurrency = await this.currencies.assertCurrencyEnabled(
      input.tenantId,
      currency,
      branchId,
    );

    const igtfProbe = await this.rates.resolve({
      tenantId: input.tenantId,
      amount: 1,
      currency: effectiveCurrency,
      documentCurrency: bill.currency,
      branchId,
      paymentMethodId: input.paymentMethodId ?? null,
    });
    const igtfRate = igtfProbe.igtfRate;
    const amount = igtfRate > 0 ? roundMoney(grossAmount / (1 + igtfRate)) : grossAmount;

    const rate = await this.rates.resolve({
      tenantId: input.tenantId,
      amount,
      currency,
      documentCurrency: bill.currency,
      branchId,
      exchangeRate: input.exchangeRate,
      currencyRateId: input.currencyRateId,
      rateReason: input.rateReason,
      paymentMethodId: input.paymentMethodId ?? null,
    });
    const grossInDocument =
      effectiveCurrency === bill.currency
        ? grossAmount
        : (
            await this.rates.convert({
              tenantId: input.tenantId,
              amount: grossAmount,
              fromCurrency: effectiveCurrency,
              toCurrency: bill.currency,
            })
          ).amount;
    const applied = roundMoney(Math.min(rate.appliedDocumentAmount, outstanding));
    if (applied <= 0) {
      throw new BadRequestException('El pago no cubre ningún monto del recibo');
    }
    const igtfInDocument =
      rate.igtfDocumentAmount ??
      roundMoney(Math.max(0, grossInDocument - rate.appliedDocumentAmount));
    const grossBaseAmount = roundMoney(grossAmount * rate.exchangeRate);

    const reference = input.paymentReference?.trim() || `Pago servicio ${bill.period}`;
    const idempotencyKey = `service-bill-payment:${bill.id}:${reference}:${effectiveCurrency}:${grossAmount}`;

    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM service_bills WHERE id = ${bill.id}::uuid AND tenant_id = ${input.tenantId}::uuid FOR UPDATE`;
        const current = await this.repo.findBill(bill.id, input.tenantId, tx);
        if (!current || current.status === 'PAID') {
          throw new ConflictException('Service bill status changed; reload and retry');
        }
        const duplicate = await tx.paymentLine.findUnique({ where: { idempotencyKey } });
        if (duplicate) throw new ConflictException('Este pago ya fue registrado');

        const remaining = roundMoney(Math.max(0, current.amount - current.paidAmount));
        const appliedToBill = roundMoney(Math.min(applied, remaining));
        const paidAmount = roundMoney(current.paidAmount + appliedToBill);
        const settled = paidAmount >= current.amount - 0.01;
        const status: ServiceBillStatus = settled ? 'PAID' : 'PENDING';
        const updated = await this.repo.updateBill(
          bill.id,
          input.tenantId,
          current.status,
          {
            paidAmount: Math.min(paidAmount, current.amount),
            igtfAmount: roundMoney(current.igtfAmount + igtfInDocument),
            status,
            paidAt: settled ? new Date() : null,
            updatedById: input.userId,
          },
          tx,
        );
        if (!updated) throw new ConflictException('Service bill status changed; reload and retry');

        await this.paymentLines.record({
          tenantId: input.tenantId,
          documentType: 'service_bill',
          documentId: bill.id,
          cashSessionId: target.sessionId,
          cashRegisterId: target.cashRegisterId,
          tx,
          lines: [
            {
              method: input.paymentMethod,
              destinationType: target.destinationType,
              destinationId: target.destinationId,
              currency: effectiveCurrency,
              amount: grossAmount,
              exchangeRate: rate.exchangeRate,
              baseAmount: grossBaseAmount,
              appliedDocumentAmount: appliedToBill,
              currencyRateId: rate.currencyRateId,
              rateReason: rate.rateReason,
              igtfAmount: rate.igtfAmount,
              igtfBaseAmount: rate.igtfBaseAmount,
              paymentReference: reference,
              idempotencyKey,
            },
          ],
        });

        await this.applyBalanceEffect({
          input,
          target,
          amount: grossAmount,
          baseAmount: grossBaseAmount,
          exchangeRate: rate.exchangeRate,
          currencyRateId: rate.currencyRateId,
          rateReason: rate.rateReason,
          appliedToBill,
          igtfAmount: rate.igtfAmount,
          igtfBaseAmount: rate.igtfBaseAmount,
          reference,
          idempotencyKey,
          tx,
        });

        await this.audit.log({
          tenantId: input.tenantId,
          userId: input.userId,
          action: 'SERVICE_BILL_PAYMENT',
          entityType: 'ServiceBill',
          entityId: bill.id,
          resource: 'services/bills',
          before: { paidAmount: current.paidAmount, status: current.status },
          after: {
            paidAmount: updated.paidAmount,
            status,
            amount: grossAmount,
            currency: effectiveCurrency,
            exchangeRate: rate.exchangeRate,
            appliedDocumentAmount: appliedToBill,
            igtfAmount: igtfInDocument,
            destinationType: target.destinationType,
            paymentReference: reference,
          },
          tx,
        });

        return {
          bill: updated,
          appliedAmount: appliedToBill,
          igtfAmount: igtfInDocument,
          destinationType: target.destinationType,
        };
      },
      { isolationLevel: 'Serializable' },
    );
  }

  private async resolveTarget(input: ServicePaymentInput): Promise<ResolvedPaymentTarget> {
    if (input.destinationType === 'EXTERNAL') {
      return {
        destinationType: 'EXTERNAL',
        destinationId: null,
        cashRegisterId: input.cashRegisterId ?? null,
        sessionId: null,
      };
    }

    if (input.destinationType === 'CASH_DRAWER') {
      if (!input.cashRegisterId)
        throw new BadRequestException('Selecciona la caja para el pago en efectivo');
      const register = await this.prisma.cashRegister.findFirst({
        where: { id: input.cashRegisterId, tenantId: input.tenantId, isActive: true },
        select: { id: true },
      });
      if (!register) throw new BadRequestException('La caja seleccionada no está activa');
      const session = input.cashSessionId
        ? await this.prisma.posSession.findFirst({
            where: {
              id: input.cashSessionId,
              tenantId: input.tenantId,
              cashRegisterId: register.id,
              status: 'open',
            },
            select: { id: true },
          })
        : await this.prisma.posSession.findFirst({
            where: {
              tenantId: input.tenantId,
              cashRegisterId: register.id,
              userId: input.userId,
              status: 'open',
            },
            orderBy: { openedAt: 'desc' },
            select: { id: true },
          });
      if (!session) throw new BadRequestException('Abra una sesión de caja para pagar en efectivo');
      const destination = await this.destinations.resolve({
        tenantId: input.tenantId,
        method: input.paymentMethod,
        cashRegisterId: register.id,
        currency: input.currency,
        paymentMethodId: input.paymentMethodId ?? undefined,
        destinationType: 'CASH_DRAWER',
      });
      return {
        destinationType: 'CASH_DRAWER',
        destinationId: destination.id,
        cashRegisterId: register.id,
        sessionId: session.id,
      };
    }

    if (!input.destinationId) {
      throw new BadRequestException('Seleccione la cuenta bancaria o billetera de pago');
    }
    const destination = await this.destinations.resolve({
      tenantId: input.tenantId,
      method: input.paymentMethod,
      cashRegisterId: input.cashRegisterId ?? '',
      currency: input.currency,
      paymentMethodId: input.paymentMethodId ?? undefined,
      destinationType: input.destinationType,
      destinationId: input.destinationId,
    });
    return {
      destinationType: destination.type,
      destinationId: destination.id,
      cashRegisterId: null,
      sessionId: null,
    };
  }

  private async registerBranch(tenantId: string, registerId: string): Promise<string | null> {
    const register = await this.prisma.cashRegister.findFirst({
      where: { id: registerId, tenantId },
      select: { branchId: true },
    });
    if (!register) throw new NotFoundException('Cash register not found');
    return register.branchId;
  }

  private async applyBalanceEffect(data: {
    input: ServicePaymentInput;
    target: ResolvedPaymentTarget;
    amount: number;
    baseAmount: number;
    exchangeRate: number;
    currencyRateId: string | null;
    rateReason?: string;
    appliedToBill: number;
    igtfAmount: number;
    igtfBaseAmount: number;
    reference: string;
    idempotencyKey: string;
    tx: Parameters<ServicesRepository['updateBill']>[4];
  }) {
    const { target, input, tx } = data;
    if (target.destinationType === 'EXTERNAL' || !target.destinationId) return;

    if (target.destinationType === 'CASH_DRAWER') {
      await this.cashBalances.adjust({
        tenantId: input.tenantId,
        registerId: target.cashRegisterId!,
        currency: normalizeCurrency(input.currency),
        delta: -data.amount,
        baseDelta: -data.baseAmount,
        client: tx,
      });
      await tx.cashMovement.create({
        data: {
          registerId: target.cashRegisterId!,
          sessionId: target.sessionId,
          type: 'out',
          amount: data.amount,
          currency: normalizeCurrency(input.currency),
          exchangeRate: data.exchangeRate,
          baseAmount: data.baseAmount,
          currencyRateId: data.currencyRateId,
          rateReason: data.rateReason ?? null,
          appliedDocumentAmount: data.appliedToBill,
          igtfAmount: data.igtfAmount || null,
          igtfBaseAmount: data.igtfBaseAmount || null,
          paymentMethod: input.paymentMethod,
          destinationType: 'CASH_DRAWER',
          referenceType: 'service_bill',
          referenceId: input.billId,
          idempotencyKey: data.idempotencyKey,
          category: 'service_bill',
          description: `Pago de servicio ${data.reference}`,
          userId: input.userId,
        },
      });
      return;
    }

    if (target.destinationType === 'BANK_ACCOUNT') {
      const debited = await tx.bankAccount.updateMany({
        where: {
          id: target.destinationId,
          tenantId: input.tenantId,
          isActive: true,
          balance: { gte: data.amount },
        },
        data: { balance: { decrement: data.amount } },
      });
      if (debited.count !== 1)
        throw new BadRequestException('Saldo de cuenta bancaria insuficiente');
      await tx.bankMovement.create({
        data: {
          tenantId: input.tenantId,
          bankAccountId: target.destinationId,
          type: 'out',
          amount: data.amount,
          currency: normalizeCurrency(input.currency),
          exchangeRate: data.exchangeRate,
          accountAmount: data.amount,
          paymentMethod: input.paymentMethod,
          referenceType: 'service_bill',
          referenceId: input.billId,
          idempotencyKey: data.idempotencyKey,
          description: `Pago de servicio ${data.reference}`,
          userId: input.userId,
        },
      });
      return;
    }

    const debited = await tx.wallet.updateMany({
      where: {
        id: target.destinationId,
        tenantId: input.tenantId,
        isActive: true,
        balance: { gte: data.amount },
      },
      data: { balance: { decrement: data.amount } },
    });
    if (debited.count !== 1) throw new BadRequestException('Saldo de billetera insuficiente');
    await tx.walletMovement.create({
      data: {
        tenantId: input.tenantId,
        walletId: target.destinationId,
        type: 'out',
        amount: data.amount,
        currency: normalizeCurrency(input.currency),
        exchangeRate: data.exchangeRate,
        accountAmount: data.amount,
        paymentMethod: input.paymentMethod,
        referenceType: 'service_bill',
        referenceId: input.billId,
        idempotencyKey: data.idempotencyKey,
        description: `Pago de servicio ${data.reference}`,
        userId: input.userId,
      },
    });
  }
}
