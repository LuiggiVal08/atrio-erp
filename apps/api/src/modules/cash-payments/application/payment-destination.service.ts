import { BadRequestException, Injectable } from '@nestjs/common';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import {
  DESTINATIONS_FOR_METHOD_TYPE,
  DEFAULT_DESTINATION_FOR_METHOD_TYPE,
  PAYMENT_DESTINATION_TYPES,
  normalizePaymentDestinationType,
  normalizePaymentMethodType,
  type PaymentDestinationType,
} from '../domain/payment-method.entity';

export const DESTINATION_TYPES = PAYMENT_DESTINATION_TYPES;
export { PAYMENT_DESTINATION_TYPES, type PaymentDestinationType };

export const METHOD_DESTINATION: Record<string, PaymentDestinationType> = {
  cash: 'CASH_DRAWER',
  transfer: 'BANK_ACCOUNT',
  card: 'BANK_ACCOUNT',
  card_pos: 'BANK_ACCOUNT',
  mobile_payment: 'BANK_ACCOUNT',
  point: 'BANK_ACCOUNT',
  digital: 'WALLET',
  wallet: 'WALLET',
  other: 'CASH_DRAWER',
};

export interface PaymentDestination {
  type: PaymentDestinationType;
  id: string;
  currency?: string;
  commissionRate?: number | null;
}

export interface ResolveDestinationInput {
  tenantId: string;
  method: string;
  cashRegisterId: string;
  currency: string;
  paymentMethodId?: string;
  destinationType?: string;
  destinationId?: string;
}

@Injectable()
export class PaymentDestinationService {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(input: ResolveDestinationInput): Promise<PaymentDestination> {
    const currency = normalizeCurrency(input.currency);

    const methodRecord = await this.prisma.paymentMethod.findFirst({
      where: {
        tenantId: input.tenantId,
        ...(input.paymentMethodId
          ? { OR: [{ id: input.paymentMethodId }, { name: input.method }] }
          : { name: input.method }),
      },
    });

    const commissionRate =
      methodRecord?.commissionRate != null ? Number(methodRecord?.commissionRate) : 0;
    const methodType =
      normalizePaymentMethodType(methodRecord?.type) ??
      normalizePaymentMethodType(input.method) ??
      'OTHER';
    const allowed = DESTINATIONS_FOR_METHOD_TYPE[methodType];
    const storedDestination = normalizePaymentDestinationType(methodRecord?.destinationType);
    const effectiveAllowed =
      storedDestination && allowed.includes(storedDestination) ? [storedDestination] : allowed;

    const requested = normalizePaymentDestinationType(input.destinationType);
    if (requested && !effectiveAllowed.includes(requested)) {
      throw new BadRequestException(`El método ${input.method} no admite el destino ${requested}`);
    }

    const expected =
      requested ?? effectiveAllowed[0] ?? DEFAULT_DESTINATION_FOR_METHOD_TYPE[methodType];
    const destinationId =
      input.destinationId ??
      (expected === 'BANK_ACCOUNT'
        ? (methodRecord?.defaultAccountId ?? undefined)
        : expected === 'WALLET'
          ? (methodRecord?.defaultWalletId ?? undefined)
          : undefined);

    if (expected === 'CASH_DRAWER') {
      if (destinationId && destinationId !== input.cashRegisterId) {
        throw new BadRequestException('El efectivo solo puede ingresar a la caja abierta');
      }
      return { type: 'CASH_DRAWER', id: input.cashRegisterId, commissionRate };
    }

    if (expected === 'BANK_ACCOUNT') {
      if (!destinationId) {
        throw new BadRequestException('Selecciona la cuenta bancaria donde se recibe el pago');
      }
      const account = await this.prisma.bankAccount.findFirst({
        where: { tenantId: input.tenantId, isActive: true, id: destinationId },
      });
      if (!account) {
        throw new BadRequestException('La cuenta bancaria destino no está activa');
      }
      if (normalizeCurrency(account.currency) !== currency) {
        throw new BadRequestException(
          `La moneda de la cuenta no coincide con el pago en ${currency}`,
        );
      }
      return { type: 'BANK_ACCOUNT', id: account.id, currency, commissionRate };
    }

    if (!destinationId) {
      throw new BadRequestException('Selecciona la billetera donde se recibe el pago');
    }
    const wallet = await this.prisma.wallet.findFirst({
      where: { tenantId: input.tenantId, isActive: true, id: destinationId },
    });
    if (!wallet) {
      throw new BadRequestException('La billetera destino no está activa');
    }
    if (normalizeCurrency(wallet.currency) !== currency) {
      throw new BadRequestException(
        `La moneda de la billetera no coincide con el pago en ${currency}`,
      );
    }
    return { type: 'WALLET', id: wallet.id, currency, commissionRate };
  }
}
