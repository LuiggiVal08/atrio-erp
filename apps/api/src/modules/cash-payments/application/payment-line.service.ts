import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { normalizeCurrency } from '@/common/utils/currency';
import { PrismaService } from '@/infrastructure/database/prisma.service';

import { CashBalanceService } from './cash-balance.service';

export interface PaymentLineInput {
  method: string;
  destinationType: string;
  destinationId?: string | null;
  paymentMethodId?: string | null;
  currency: string;
  amount: number;
  exchangeRate?: number;
  baseAmount?: number;
  appliedDocumentAmount?: number;
  currencyRateId?: string | null;
  rateReason?: string | null;
  igtfAmount?: number | null;
  igtfBaseAmount?: number | null;
  surchargeAmount?: number | null;
  surchargeBaseAmount?: number | null;
  withholdingAmount?: number | null;
  withholdingBaseAmount?: number | null;
  withholdingTaxType?: string | null;
  paymentReference?: string | null;
  lineType?: string;
  idempotencyKey?: string;
}

type DbClient = PrismaService | Prisma.TransactionClient;

export const normalizeDenominationBreakdown = (
  input: Record<string, number> | undefined,
  expectedAmount: number,
): Record<string, number> | undefined => {
  if (!input) return undefined;
  const entries = Object.entries(input)
    .map(([denomination, quantity]) => [Number(denomination), Number(quantity)] as const)
    .filter(
      ([denomination, quantity]) =>
        Number.isFinite(denomination) &&
        denomination > 0 &&
        Number.isInteger(quantity) &&
        quantity > 0,
    );
  if (!entries.length) {
    throw new BadRequestException('El desglose físico no contiene denominaciones válidas');
  }
  const total = entries.reduce((sum, [denomination, quantity]) => sum + denomination * quantity, 0);
  if (Math.abs(total - expectedAmount) > 0.01) {
    throw new BadRequestException(
      `El desglose físico totaliza ${total} y no coincide con el monto ${expectedAmount}`,
    );
  }
  return Object.fromEntries(
    entries.map(([denomination, quantity]) => [String(denomination), quantity]),
  );
};

@Injectable()
export class PaymentLineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balances: CashBalanceService,
  ) {}

  async record(input: {
    tenantId: string;
    documentType: string;
    documentId: string;
    cashSessionId?: string | null;
    cashRegisterId?: string | null;
    lines: PaymentLineInput[];
    tx?: DbClient;
  }): Promise<number> {
    const db = input.tx ?? this.prisma;
    if (input.lines.length === 0) return 0;
    const result = await db.paymentLine.createMany({
      data: input.lines.map((line, index) => ({
        tenantId: input.tenantId,
        documentType: input.documentType,
        documentId: input.documentId,
        cashSessionId: input.cashSessionId ?? null,
        cashRegisterId: input.cashRegisterId ?? null,
        paymentMethodId: line.paymentMethodId ?? null,
        method: line.method,
        destinationType: line.destinationType,
        destinationId: line.destinationId ?? null,
        currency: normalizeCurrency(line.currency),
        amount: line.amount,
        exchangeRate: line.exchangeRate ?? 1,
        baseAmount: line.baseAmount ?? line.amount,
        appliedDocumentAmount: line.appliedDocumentAmount,
        currencyRateId: line.currencyRateId ?? null,
        rateReason: line.rateReason ?? null,
        igtfAmount: line.igtfAmount ?? null,
        igtfBaseAmount: line.igtfBaseAmount ?? null,
        surchargeAmount: line.surchargeAmount ?? null,
        surchargeBaseAmount: line.surchargeBaseAmount ?? null,
        withholdingAmount: line.withholdingAmount ?? null,
        withholdingBaseAmount: line.withholdingBaseAmount ?? null,
        withholdingTaxType: line.withholdingTaxType ?? null,
        paymentReference: line.paymentReference ?? null,
        lineType: line.lineType ?? 'PAYMENT',
        idempotencyKey:
          line.idempotencyKey ??
          `${input.documentType}:${input.documentId}:${index}:${normalizeCurrency(line.currency)}:${line.method}:${line.lineType ?? 'PAYMENT'}`,
      })),
      skipDuplicates: true,
    });
    return result.count;
  }

  async recordCashEffect(input: {
    tenantId: string;
    registerId: string;
    sessionId?: string | null;
    currency: string;
    amount: number;
    direction: 'in' | 'out';
    baseAmount?: number;
    movementType?: string;
    reason?: string;
    reference?: string;
    referenceType?: string;
    referenceId?: string;
    description?: string;
    userId: string;
    paymentMethod?: string;
    exchangeRate?: number;
    denominationBreakdown?: Record<string, number>;
    tx?: DbClient;
  }) {
    const db = input.tx ?? this.prisma;
    const currency = normalizeCurrency(input.currency);
    const delta = input.direction === 'in' ? input.amount : -input.amount;
    await this.balances.adjust({
      tenantId: input.tenantId,
      registerId: input.registerId,
      currency,
      delta,
      baseDelta:
        input.baseAmount !== undefined
          ? input.direction === 'in'
            ? input.baseAmount
            : -input.baseAmount
          : undefined,
      client: db,
    });
    return db.cashMovement.create({
      data: {
        registerId: input.registerId,
        sessionId: input.sessionId ?? null,
        type: input.direction,
        amount: input.amount,
        currency,
        exchangeRate: input.exchangeRate ?? 1,
        baseAmount: input.baseAmount ?? input.amount,
        paymentMethod: input.paymentMethod ?? 'cash',
        destinationType: 'CASH_DRAWER',
        movementType: input.movementType,
        reason: input.reason,
        reference: input.reference,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        description: input.description,
        userId: input.userId,
        ...(input.denominationBreakdown
          ? { denominationBreakdown: input.denominationBreakdown }
          : {}),
      },
    });
  }

  async listForDocument(tenantId: string, documentType: string, documentId: string) {
    return this.prisma.paymentLine.findMany({
      where: { tenantId, documentType, documentId },
      orderBy: { createdAt: 'asc' },
    });
  }
}
